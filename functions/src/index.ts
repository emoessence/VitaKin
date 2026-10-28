//functions/src/index.ts
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { initializeApp } from "firebase-admin/app";
import { DocumentReference, getFirestore, Timestamp, type Transaction } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { randomInt } from "node:crypto";
import { lookupNames } from "./medicineNames";

const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

initializeApp();
const db = getFirestore();

/** Must match the region in src/services/inviteService.ts. */
const REGION = "asia-southeast1";
/** 32 characters, no 0/O/1/I so codes survive being read out or typed. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;
const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;
const ATTEMPT_WINDOW_MS = 60 * 60 * 1000;
const INVALID_CODE = "That code is not valid or has expired.";

type Role = "caregiver" | "dependent";

function makeCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

const normalise = (raw: unknown) =>
  String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

/**
 * Caregiver creates a single-use code (7 days).
 *  - role "dependent": links an existing managed profile (memberId) to whoever redeems it.
 *  - role "caregiver": grants caregiver access; only the family group owner may do this.
 */
export const createInvite = onCall({ region: REGION }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Please log in.");

  const { familyId, role, memberId } = (request.data ?? {}) as {
    familyId?: string;
    role?: Role;
    memberId?: string;
  };
  if (!familyId || (role !== "caregiver" && role !== "dependent")) {
    throw new HttpsError("invalid-argument", "Missing family or role.");
  }

  const [family, access] = await Promise.all([
    db.doc(`familyGroups/${familyId}`).get(),
    db.doc(`familyAccess/${familyId}_${uid}`).get(),
  ]);
  if (!family.exists || access.data()?.accessRole !== "caregiver") {
    throw new HttpsError("permission-denied", "Only caregivers can create invites.");
  }
  if (role === "caregiver" && family.data()?.createdBy !== uid) {
    throw new HttpsError("permission-denied", "Only the family group owner can invite caregivers.");
  }

  let memberRef: DocumentReference | null = null;
  if (role === "dependent") {
    if (!memberId) throw new HttpsError("invalid-argument", "Choose a family member to link.");
    memberRef = db.doc(`familyMembers/${memberId}`);
    const member = await memberRef.get();
    if (!member.exists || member.data()?.familyId !== familyId) {
      throw new HttpsError("not-found", "This profile could not be found.");
    }
    if (member.data()?.linkStatus === "linked") {
      throw new HttpsError("failed-precondition", "This profile is already linked to an account.");
    }
  }

  // A new code replaces any open one for the same profile.
  const batch = db.batch();
  if (memberRef) {
    const open = await db
      .collection("invites")
      .where("familyId", "==", familyId)
      .where("memberId", "==", memberId)
      .where("status", "==", "open")
      .get();
    open.forEach((d) => batch.update(d.ref, { status: "revoked" }));
  }

  let code = makeCode();
  for (let i = 0; i < 5 && (await db.doc(`invites/${code}`).get()).exists; i++) code = makeCode();

  const expiresAt = Timestamp.fromMillis(Date.now() + INVITE_TTL_MS);
  batch.create(db.doc(`invites/${code}`), {
    code,
    familyId,
    role,
    ...(memberId ? { memberId } : {}),
    createdBy: uid,
    createdAt: Timestamp.now(),
    expiresAt,
    status: "open",
  });
  if (memberRef) batch.update(memberRef, { linkStatus: "pending" });
  await batch.commit();

  return { code, expiresAt: expiresAt.toMillis() };
});

/** Collections keyed by familyId that hold a family's health data. */
const DATA_COLLECTIONS = ["medications", "appointments", "reminders", "healthRecords", "familyHealthHistory"];

/**
 * A user who is already in a family may only move if that family is an empty one of their own:
 * they created it, they are its only access holder and only member, and it holds no health data.
 * Returns the documents to delete, or throws.
 */
async function emptySoloFamilyRefs(tx: Transaction, uid: string, familyId: string): Promise<DocumentReference[]> {
  const notEmpty = () =>
    new HttpsError(
      "failed-precondition",
      "You already belong to a family with other members or health records, so you cannot join another."
    );
  const groupRef = db.doc(`familyGroups/${familyId}`);
  const [group, access, members] = await Promise.all([
    tx.get(groupRef),
    tx.get(db.collection("familyAccess").where("familyId", "==", familyId)),
    tx.get(db.collection("familyMembers").where("familyId", "==", familyId)),
  ]);
  if (group.data()?.createdBy !== uid || access.size !== 1 || members.size > 1) throw notEmpty();
  if (members.size === 1 && members.docs[0].data().linkedUserId !== uid) throw notEmpty();
  for (const name of DATA_COLLECTIONS) {
    const snap = await tx.get(db.collection(name).where("familyId", "==", familyId).limit(1));
    if (!snap.empty) throw notEmpty();
  }
  return [groupRef, ...access.docs.map((d) => d.ref), ...members.docs.map((d) => d.ref)];
}

/**
 * The signed-in user redeems a code. In ONE transaction: grant familyAccess,
 * link the member (dependent invites) and mark the invite used.
 */
export const acceptInvite = onCall({ region: REGION }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Please log in.");

  // Best-effort throttle against guessing codes.
  const attemptsRef = db.doc(`inviteAttempts/${uid}`);
  const attempts = (await attemptsRef.get()).data() as { count: number; windowStart: number } | undefined;
  const now = Date.now();
  const inWindow = !!attempts && now - attempts.windowStart < ATTEMPT_WINDOW_MS;
  if (inWindow && attempts!.count >= MAX_FAILED_ATTEMPTS) {
    throw new HttpsError("resource-exhausted", "Too many attempts. Please try again later.");
  }
  const fail = async (): Promise<never> => {
    await attemptsRef.set({
      count: inWindow ? attempts!.count + 1 : 1,
      windowStart: inWindow ? attempts!.windowStart : now,
    });
    throw new HttpsError("not-found", INVALID_CODE);
  };

  const code = normalise(request.data?.code);
  if (code.length !== CODE_LENGTH) return fail();

  const inviteRef = db.doc(`invites/${code}`);
  const result = await db.runTransaction(async (tx) => {
    // All reads first, then writes.
    const inviteSnap = await tx.get(inviteRef);
    const invite = inviteSnap.data();
    if (!invite || invite.status !== "open" || invite.expiresAt.toMillis() < now) return null;

    const targetFamily = await tx.get(db.doc(`familyGroups/${invite.familyId}`));
    if (!targetFamily.exists) return null;

    // Already in a family: only allowed to move out of an empty family of their own.
    const existing = await tx.get(db.collection("familyAccess").where("userId", "==", uid).limit(1));
    let discard: DocumentReference[] = [];
    if (!existing.empty) {
      const currentFamilyId = existing.docs[0].data().familyId as string;
      if (currentFamilyId === invite.familyId) {
        throw new HttpsError("failed-precondition", "You are already in this family.");
      }
      discard = await emptySoloFamilyRefs(tx, uid, currentFamilyId);
    }

    let memberRef: DocumentReference | null = null;
    if (invite.role === "dependent") {
      memberRef = db.doc(`familyMembers/${invite.memberId}`);
      const member = await tx.get(memberRef);
      if (!member.exists || member.data()?.linkStatus === "linked") return null;
    }

    discard.forEach((ref) => tx.delete(ref));
    const accessId = `${invite.familyId}_${uid}`;
    tx.set(db.doc(`familyAccess/${accessId}`), {
      accessId,
      familyId: invite.familyId,
      userId: uid,
      accessRole: invite.role,
      grantedAt: Timestamp.now(),
    });
    if (memberRef) tx.update(memberRef, { linkedUserId: uid, linkStatus: "linked" });
    tx.update(inviteRef, { status: "accepted", acceptedBy: uid, acceptedAt: Timestamp.now() });
    return { familyId: invite.familyId as string, role: invite.role as Role };
  });

  if (!result) return fail();
  await attemptsRef.delete().catch(() => undefined);
  return result;
});

/*AI medication purpose and side effects*/
async function fetchLabel(name: string) {
  const q = encodeURIComponent(`openfda.generic_name:"${name}" OR openfda.brand_name:"${name}" OR openfda.substance_name:"${name}"`);
  const res = await fetch(`https://api.fda.gov/drug/label.json?search=${q}&limit=1`,
    {signal: AbortSignal.timeout(15000),}
  );

  if (res.status === 404) {return null;}
  if (!res.ok) {throw new Error(`openFDA returned HTTP ${res.status}`);}

  const data = await res.json();
  const r = data.results?.[0];

  if (!r) return null;

  return {
    indications: r.indications_and_usage?.[0]?.slice(0, 2000),
    adverse: r.adverse_reactions?.[0]?.slice(0, 2000),
  };
}

const MODELS = ["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash"];

async function generateWithFallback(ai: GoogleGenAI, contents: string) {
  let lastError: unknown;
  for (const model of MODELS) {
    try {
      return await ai.models.generateContent({
        model,
        contents,
        config: {
          responseMimeType: "application/json",
          temperature: 0.2,
          maxOutputTokens: 1000,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          httpOptions: { timeout: 20_000 },
        },
      });
    } catch (e) {
      //console.warn(`[Medication AI] ${model} failed`, e);
      lastError = e;
    }
  }
  throw lastError;
}

export const getMedicationInfo = onCall(
  {
    secrets: [GEMINI_API_KEY],
    region: REGION,
    timeoutSeconds: 120,
    memory: "512MiB",
  },
  async (req) => {
    console.log("[Medication AI] handler entered", { hasAuth: !!req.auth, data: req.data });
    if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
    const name = String(req.data?.name ?? "").trim();
    if (!name) throw new HttpsError("invalid-argument", "Medication name required.");

    // 1. Look up the label on openFDA (INN/local names are mapped to US names).
    //console.log("[Medication AI] Starting openFDA request for", name);
    //const fdaStart = Date.now();

    let label: Awaited<ReturnType<typeof fetchLabel>> = null;
    try {
      for (const candidate of lookupNames(name)) {
        label = await fetchLabel(candidate);
        //console.log("[Medication AI] tried", candidate, "found:", !!label?.indications);
        if (label?.indications) break;
      }
    } catch (e) {
      //console.error("[Medication AI] openFDA failed", e);
      throw new HttpsError("unavailable", "The drug label service is not responding.");
    }

    //console.log(`[Medication AI] openFDA completed in ${Date.now() - fdaStart}ms`);
    if (!label?.indications) return { found: false }; // never let the model guess

    // 2. Summarise the label with Gemini.
    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY.value() });
    //console.log("[Medication AI] Starting Gemini request");
    //const geminiStart = Date.now();

    const prompt =
      `Using ONLY the label text below, write for a layperson (reading age ~12).\n` +
      `Return JSON: {"purpose": string (1-2 sentences), "sideEffects": string[] (max 6, common only)}.\n` +
      `If the text doesn't support something, omit it. No dosing advice.\n\n` +
      `INDICATIONS:\n${label.indications}\n\nADVERSE REACTIONS:\n${label.adverse ?? "n/a"}`;

    let out;
    try {
      out = await generateWithFallback(ai, prompt);
    } catch (e) {
      //console.error("[Medication AI] all models failed", e);
      throw new HttpsError("unavailable", "The AI service is busy. Please try again in a minute.");
    }
    
    /* let out;
    try {
      out = await 
      ai.models.generateContent({
        model: "gemini-3.8-flash",
        contents:
          `Using ONLY the label text below, write for a layperson (reading age ~12).\n` +
          `Return JSON: {"purpose": string (1-2 sentences), "sideEffects": string[] (max 6, common only)}.\n` +
          `If the text doesn't support something, omit it. No dosing advice.\n\n` +
          `INDICATIONS:\n${label.indications}\n\nADVERSE REACTIONS:\n${label.adverse ?? "n/a"}`,
        config: {
          responseMimeType: "application/json",
          temperature: 0.2,
          maxOutputTokens: 1000, // 400 can cut the JSON off
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          httpOptions: { timeout: 30_000 },
        },
      });
    } catch (e) {
      console.error("[Medication AI] Gemini failed", e);
      throw new HttpsError("unavailable", "The AI service is busy. Please try again.");
    } */

    // 3. Parse the JSON.
    let parsed: { purpose?: string; sideEffects?: string[] };
    try {
      parsed = JSON.parse(out.text ?? "{}");
    } catch (e) {
      console.error("[Medication AI] bad JSON", e, out.text);
      throw new HttpsError("internal", "The AI response could not be read.");
    }

    return { found: true, ...parsed, source: "U.S. FDA drug label (openFDA)" };
  }
);

export * from "./suggestions";
