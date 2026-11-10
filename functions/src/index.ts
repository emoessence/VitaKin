//functions/src/index.ts
import { GoogleGenAI } from "@google/genai";
import { DocumentReference, FieldValue, QueryDocumentSnapshot, Timestamp, Transaction } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { createHash, randomInt } from "node:crypto";
import { DAY_MS, db, firstName, generateWithFallback, REGION } from "./common";
import { lookupNames } from "./medicineNames";

const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

/** 32 characters, no 0/O/1/I so codes survive being read out or typed. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 8;
const INVITE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;
const ATTEMPT_WINDOW_MS = 60 * 60 * 1000;
const INVALID_CODE = "That code is not valid.";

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

/** Only the hash is stored; it is also the invite document ID (= inviteId). */
const hashCode = (code: string) => createHash("sha256").update(code).digest("hex");

/** Throws a specific message for codes that exist but cannot be used. */
function assertUsable(invite: FirebaseFirestore.DocumentData, now: number): void {
  if (invite.status === "accepted") throw new HttpsError("failed-precondition", "This code has already been used.");
  if (invite.status === "revoked") throw new HttpsError("failed-precondition", "This code was cancelled. Ask for a new one.");
  if (invite.status !== "open" || invite.expiresAt.toMillis() < now) {
    throw new HttpsError("failed-precondition", "This code has expired. Ask for a new one.");
  }
}

/** Shared guess throttle for validateInvite and acceptInvite. */
async function guardAttempts(uid: string) {
  const ref = db.doc(`inviteAttempts/${uid}`);
  const data = (await ref.get()).data() as { count: number; windowStart: number } | undefined;
  const now = Date.now();
  const inWindow = !!data && now - data.windowStart < ATTEMPT_WINDOW_MS;
  if (inWindow && data!.count >= MAX_FAILED_ATTEMPTS) {
    throw new HttpsError("resource-exhausted", "Too many attempts. Please try again later.");
  }
  return {
    now,
    fail: async (): Promise<never> => {
      await ref.set({
        count: inWindow ? data!.count + 1 : 1,
        windowStart: inWindow ? data!.windowStart : now,
      });
      throw new HttpsError("not-found", INVALID_CODE);
    },
    clear: () => ref.delete().catch(() => undefined),
  };
}
const MAX_MOVE_DOCS = 2000;

/** Collections keyed by familyId that hold a family's health data. */
const DATA_COLLECTIONS = ["medications", "appointments", "reminders", "healthRecords", "familyHealthHistory"];

/**
 * Creates a single-use code (24 hours).
 *  - memberId given: links that unlinked profile to whoever redeems it (caregiver or dependent).
 *  - memberId omitted: the joiner brings their own profile (and any records they already have).
 * Dependent codes: any caregiver. Caregiver codes: the family owner only.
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
  let openQuery = db.collection("invites").where("familyId", "==", familyId).where("status", "==", "open");
  if (memberId) {
    memberRef = db.doc(`familyMembers/${memberId}`);
    const member = await memberRef.get();
    if (!member.exists || member.data()?.familyId !== familyId) {
      throw new HttpsError("not-found", "This profile could not be found.");
    }
    if (member.data()?.linkStatus === "linked" || member.data()?.linkedUserId) {
      throw new HttpsError("failed-precondition", "This profile is already linked to an account.");
    }
    openQuery = openQuery.where("memberId", "==", memberId);
  } else {
    // Profile-less codes: a new one replaces the open one of the same role.
    openQuery = openQuery.where("memberId", "==", null).where("role", "==", role);
  }

  const batch = db.batch();
  (await openQuery.get()).forEach((d) => batch.update(d.ref, { status: "revoked", revokedBy: uid }));

  let code = makeCode();
  for (let i = 0; i < 5 && (await db.doc(`invites/${hashCode(code)}`).get()).exists; i++) code = makeCode();
  const inviteId = hashCode(code);

  const expiresAt = Timestamp.fromMillis(Date.now() + INVITE_TTL_MS);
  batch.create(db.doc(`invites/${inviteId}`), {
    inviteId,
    codeHash: inviteId,
    familyId,
    role,
    memberId: memberId ?? null,
    createdBy: uid,
    createdAt: Timestamp.now(),
    expiresAt,
    status: "open",
  });
  if (memberRef) batch.update(memberRef, { linkStatus: "pending" });
  await batch.commit();

  return { code, inviteId, role, expiresAt: expiresAt.toMillis() };
});

/** Confirmation-screen data only: no health data, no hashes. */
export const validateInvite = onCall({ region: REGION }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Please log in.");
  const guard = await guardAttempts(uid);

  const code = normalise(request.data?.code);
  if (code.length !== CODE_LENGTH) return guard.fail();
  const invite = (await db.doc(`invites/${hashCode(code)}`).get()).data();
  if (!invite) return guard.fail();
  assertUsable(invite, guard.now);

  const family = await db.doc(`familyGroups/${invite.familyId}`).get();
  if (!family.exists) return guard.fail();

  const mine = await db.collection("familyAccess").where("userId", "==", uid).limit(1).get();
  if (!mine.empty && mine.docs[0].get("familyId") === invite.familyId) {
    throw new HttpsError("failed-precondition", "You are already in this family.");
  }

  const owner = await db
    .collection("familyMembers")
    .where("familyId", "==", invite.familyId)
    .where("linkedUserId", "==", family.data()?.createdBy)
    .limit(1)
    .get();
  //const ownerName = (owner.docs[0]?.get("name") as string | undefined)?.trim().split(/\s+/)[0];
  const ownerNameRaw = owner.docs[0]?.get("name") as string | undefined;
  const ownerName = ownerNameRaw ? firstName(ownerNameRaw) : undefined;

  let memberName: string | undefined;
  if (invite.memberId) {
    const member = await db.doc(`familyMembers/${invite.memberId}`).get();
    if (!member.exists || member.data()?.linkStatus === "linked") return guard.fail();
    memberName = member.data()?.name as string;
  }

  return {
    role: invite.role as Role,
    familyName: ownerName ? `${ownerName}'s family group` : "a family group",
    memberName,
    newProfile: !invite.memberId,
    moving: !mine.empty,
    expiresAt: invite.expiresAt.toMillis() as number,
  };
});

/** Cancels open codes: one code (inviteId) or every open code for a profile (memberId). */
export const revokeInvite = onCall({ region: REGION }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Please log in.");
  const { familyId, inviteId, memberId } = (request.data ?? {}) as {
    familyId?: string;
    inviteId?: string;
    memberId?: string;
  };
  if (!familyId || (!inviteId && !memberId)) throw new HttpsError("invalid-argument", "Missing fields.");

  const access = await db.doc(`familyAccess/${familyId}_${uid}`).get();
  if (access.data()?.accessRole !== "caregiver") {
    throw new HttpsError("permission-denied", "Only caregivers can cancel invites.");
  }

  let query = db.collection("invites").where("familyId", "==", familyId).where("status", "==", "open");
  if (inviteId) query = query.where("inviteId", "==", inviteId);
  if (memberId) query = query.where("memberId", "==", memberId);
  const open = await query.get();

  const batch = db.batch();
  open.forEach((d) => batch.update(d.ref, { status: "revoked", revokedBy: uid }));
  // A profile that was waiting for this code goes back to unlinked.
  const memberIds = new Set(open.docs.map((d) => d.get("memberId") as string | null).filter(Boolean) as string[]);
  memberIds.forEach((id) => batch.update(db.doc(`familyMembers/${id}`), { linkStatus: "none" }));
  await batch.commit();
  return { revoked: open.size };
});

// ---------- moving a person out of their own (solo) family ----------

interface MovePlan {
  groupRef: DocumentReference;
  accessRef: DocumentReference;
  /** The person's own profile in the old family, if it exists. */
  ownMember: QueryDocumentSnapshot | null;
  /** Every doc whose familyId must change (records and dose logs). */
  records: DocumentReference[];
  dismissals: QueryDocumentSnapshot[];
  openInvites: DocumentReference[];
}

/**
 * A user already in a family may only move if they are alone in a family they created:
 * one access holder, at most their own profile, and no records for anyone else.
 * Reads only; the caller does the writes. Throws if the move is not allowed.
 */
async function planMove(tx: Transaction, uid: string, familyId: string): Promise<MovePlan> {
  const groupRef = db.doc(`familyGroups/${familyId}`);
  const [group, access, members, invites, dismissed] = await Promise.all([
    tx.get(groupRef),
    tx.get(db.collection("familyAccess").where("familyId", "==", familyId)),
    tx.get(db.collection("familyMembers").where("familyId", "==", familyId)),
    tx.get(db.collection("invites").where("familyId", "==", familyId).where("status", "==", "open")),
    tx.get(db.collection("dismissedSuggestions").where("familyId", "==", familyId)),
  ]);

  if (group.data()?.createdBy !== uid) {
    throw new HttpsError("failed-precondition", "You are already a member of another family.");
  }
  const notAlone = () =>
    new HttpsError(
      "failed-precondition",
      "Your current family has other people (or their records), so you cannot join another family."
    );
  if (access.size !== 1 || access.docs[0].get("userId") !== uid || members.size > 1) throw notAlone();
  const ownMember = members.docs[0] ?? null;
  if (ownMember && ownMember.get("linkedUserId") !== uid) throw notAlone();
  const ownId = ownMember?.id ?? null;

  const records: DocumentReference[] = [];
  for (const name of DATA_COLLECTIONS) {
    const snap = await tx.get(db.collection(name).where("familyId", "==", familyId));
    for (const d of snap.docs) {
      if (d.get("memberId") !== ownId) throw notAlone();
      records.push(d.ref);
      if (name === "medications") {
        const logs = await tx.get(d.ref.collection("doseLogs"));
        logs.docs.forEach((l) => records.push(l.ref));
      }
    }
  }
  if (records.length > MAX_MOVE_DOCS) {
    throw new HttpsError("failed-precondition", "You have too many records to move at once.");
  }

  return {
    groupRef,
    accessRef: access.docs[0].ref,
    ownMember,
    records,
    dismissals: dismissed.docs.filter((d) => d.get("memberId") === ownId),
    openInvites: invites.docs.map((d) => d.ref),
  };
}

/** Name and date of birth for someone joining without an existing profile. */
function parseProfile(raw: unknown): { name: string; dob: Date; sex: string } | null {
  const p = (raw ?? {}) as { name?: unknown; dateOfBirth?: unknown; sex?: unknown };
  const name = String(p.name ?? "").trim();
  const ms = Number(p.dateOfBirth);
  const sex = ["female", "male", "unspecified"].includes(String(p.sex)) ? String(p.sex) : "unspecified";
  if (!name || name.length > 100 || !Number.isFinite(ms)) return null;
  const dob = new Date(ms);
  if (dob.getTime() > Date.now() || dob.getFullYear() < 1900) return null;
  return { name, dob, sex };
}

/**
 * Redeems a code in ONE transaction. The invite status is re-checked inside it, so two
 * simultaneous attempts cannot both succeed.
 *  - code with a profile: link that profile. The joiner's old solo family must hold no records.
 *  - code without a profile: use the joiner's own profile (moved here with all its records),
 *    or create one from `profile` if they have none.
 */
export const acceptInvite = onCall({ region: REGION }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Please log in.");
  const guard = await guardAttempts(uid);

  const code = normalise(request.data?.code);
  if (code.length !== CODE_LENGTH) return guard.fail();
  const profile = parseProfile(request.data?.profile);

  const inviteRef = db.doc(`invites/${hashCode(code)}`);
  const result = await db.runTransaction(async (tx) => {
    // ---- reads ----
    const invite = (await tx.get(inviteRef)).data();
    if (!invite) return null;
    assertUsable(invite, Date.now());
    const targetId = invite.familyId as string;

    if (!(await tx.get(db.doc(`familyGroups/${targetId}`))).exists) return null;

    const existing = await tx.get(db.collection("familyAccess").where("userId", "==", uid).limit(1));
    let plan: MovePlan | null = null;
    if (!existing.empty) {
      const currentId = existing.docs[0].data().familyId as string;
      if (currentId === targetId) throw new HttpsError("failed-precondition", "You are already in this family.");
      plan = await planMove(tx, uid, currentId);
    }

    const linkRef = invite.memberId ? db.doc(`familyMembers/${invite.memberId}`) : null;
    if (linkRef) {
      const member = await tx.get(linkRef);
      const m = member.data();
      if (!m || m.familyId !== targetId || m.linkStatus === "linked" || m.linkedUserId) return null;
      if (plan && plan.records.length > 0) {
        throw new HttpsError(
          "failed-precondition",
          "You already have health records. Ask for a code that is not tied to a profile, so your records can move with you."
        );
      }
    } else if (!plan?.ownMember && !profile) {
      throw new HttpsError("invalid-argument", "Enter your name and date of birth to join.");
    }

    // ---- writes ----
    if (plan) {
      tx.delete(plan.groupRef);
      tx.delete(plan.accessRef);
      plan.openInvites.forEach((r) => tx.update(r, { status: "revoked", revokedBy: uid }));

      if (linkRef) {
        // Linking to an existing profile: the old, record-free profile is not needed.
        if (plan.ownMember) tx.delete(plan.ownMember.ref);
        plan.dismissals.forEach((d) => tx.delete(d.ref));
      } else if (plan.ownMember) {
        // Bring the person's own profile and records into the new family.
        const relationship = plan.ownMember.get("relationship") as string;
        tx.update(plan.ownMember.ref, {
          familyId: targetId,
          // "Self" only made sense in their own family.
          relationship: relationship === "Self" ? "Other relative" : relationship,
        });
        plan.records.forEach((r) => tx.update(r, { familyId: targetId }));
        plan.dismissals.forEach((d) => {
          // The family ID is part of these documents' IDs, so they are re-created.
          const id = `${targetId}_${d.get("memberId")}_${d.get("guidelineId")}_${d.get("doseNumber") ?? 0}`;
          tx.set(db.doc(`dismissedSuggestions/${id}`), { ...d.data(), familyId: targetId });
          tx.delete(d.ref);
        });
      }
    }

    if (linkRef) {
      tx.update(linkRef, { linkedUserId: uid, linkStatus: "linked" });
    } else if (!plan?.ownMember && profile) {
      const ref = db.collection("familyMembers").doc();
      tx.set(ref, {
        memberId: ref.id,
        familyId: targetId,
        name: profile.name,
        dateOfBirth: Timestamp.fromDate(profile.dob),
        sex: profile.sex,
        relationship: "Other relative", // the owner can change it with "Edit relationship"
        linkedUserId: uid,
        linkStatus: "linked",
      });
    }

    const accessId = `${targetId}_${uid}`;
    tx.set(db.doc(`familyAccess/${accessId}`), {
      accessId,
      familyId: targetId,
      userId: uid,
      accessRole: invite.role,
      grantedAt: Timestamp.now(),
    });
    tx.update(inviteRef, { status: "accepted", acceptedBy: uid, acceptedAt: Timestamp.now() });
    return { familyId: targetId, role: invite.role as Role };
  });

  if (!result) return guard.fail();
  await guard.clear();
  return result;
});

export const deleteFamilyMember = onCall({ region: REGION, timeoutSeconds: 120 }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Please log in.");

  const { familyId, memberId } = (request.data ?? {}) as { familyId?: string; memberId?: string };
  if (!familyId || !memberId) throw new HttpsError("invalid-argument", "Missing family or member.");

  // ---- checks (nothing is deleted until all pass) ----
  const access = await db.doc(`familyAccess/${familyId}_${uid}`).get();
  if (access.data()?.accessRole !== "caregiver") {
    throw new HttpsError("permission-denied", "Only caregivers can remove family members.");
  }

  const ref = db.doc(`familyMembers/${memberId}`);
  const [member, family] = await Promise.all([ref.get(), db.doc(`familyGroups/${familyId}`).get()]);
  if (!member.exists || member.get("familyId") !== familyId) {
    throw new HttpsError("not-found", "This profile could not be found.");
  }

  const ownerId = family.get("createdBy") as string | undefined;
  const linkedUserId = member.get("linkedUserId") as string | undefined;

  if (linkedUserId) {
    // The owner is the group's anchor: never removable here.
    if (linkedUserId === ownerId) {
      throw new HttpsError("failed-precondition", "The family owner cannot be removed.");
    }
    // Only the owner may remove someone who has an account.
    if (ownerId !== uid) {
      throw new HttpsError("permission-denied", "Only the family owner can remove a person with an account.");
    }
  }

  // ---- deletions (ordered so a failed run can simply be retried) ----

  // 1. Open invite codes for this profile
  const invites = await db
    .collection("invites")
    .where("familyId", "==", familyId)
    .where("memberId", "==", memberId)
    .where("status", "==", "open")
    .get();
  await Promise.all(invites.docs.map((d) => d.ref.update({ status: "revoked", revokedBy: uid })));

  // 2. Records (recursiveDelete also removes a medication's doseLogs)
  for (const name of [...DATA_COLLECTIONS, "dismissedSuggestions"]) {
    const snap = await db
      .collection(name)
      .where("familyId", "==", familyId)
      .where("memberId", "==", memberId)
      .get();
    for (const d of snap.docs) await db.recursiveDelete(d.ref);
  }

  // 3. The person's access to the family (linked profiles only)
  if (linkedUserId) {
    await db.doc(`familyAccess/${familyId}_${linkedUserId}`).delete();
  }

  // 4. The profile itself, last
  await ref.delete();
  return { ok: true };
});

/** Owner only: removes someone's access and unlinks their profile. Records are kept. */
export const revokeMemberAccess = onCall({ region: REGION }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Please log in.");
  const { familyId, userId } = (request.data ?? {}) as { familyId?: string; userId?: string };
  if (!familyId || !userId) throw new HttpsError("invalid-argument", "Missing fields.");

  const family = await db.doc(`familyGroups/${familyId}`).get();
  if (!family.exists || family.get("createdBy") !== uid) {
    throw new HttpsError("permission-denied", "Only the family owner can remove access.");
  }
  if (userId === uid) throw new HttpsError("failed-precondition", "You cannot remove your own access.");

  const profile = await db
    .collection("familyMembers")
    .where("familyId", "==", familyId)
    .where("linkedUserId", "==", userId)
    .limit(1)
    .get();

  const batch = db.batch();
  batch.delete(db.doc(`familyAccess/${familyId}_${userId}`));
  profile.forEach((d) => batch.update(d.ref, { linkedUserId: FieldValue.delete(), linkStatus: "none" }));
  await batch.commit();
  return { ok: true };
});

/*AI medication purpose and side effects*/
async function fetchLabel(name: string) {
  // Quotes and backslashes would break out of the quoted search term.
  const safe = name.replace(/["\\]/g, " ").trim();
  if (!safe) return null;
  const q = encodeURIComponent(`openfda.generic_name:"${safe}" OR openfda.brand_name:"${safe}" OR openfda.substance_name:"${safe}"`);
  // Optional free key (OPENFDA_API_KEY) raises the rate limit.
  const key = process.env.OPENFDA_API_KEY ? `&api_key=${encodeURIComponent(process.env.OPENFDA_API_KEY)}` : "";
  const res = await fetch(`https://api.fda.gov/drug/label.json?search=${q}&limit=5${key}`, {
    signal: AbortSignal.timeout(15000),
  });

  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`openFDA returned HTTP ${res.status}`);

  const data = await res.json();
  const results: any[] = data.results ?? [];

  // A label for the medicine on its own, not a combination such as "sitagliptin and metformin".
  const isSingle = (r: any) => {
    const g = r.openfda?.generic_name;
    if (!Array.isArray(g) || g.length !== 1) return false;
    const n = String(g[0]).toLowerCase();
    return n.startsWith(name.toLowerCase()) && !/\band\b|,|\//.test(n);
  };
  const hasText = (r: any) => !!r.indications_and_usage?.[0];
  const r = results.find((x) => isSingle(x) && hasText(x)) ?? results.find(hasText) ?? results[0];
  if (!r) return null;

  return {
    indications: r.indications_and_usage?.[0]?.slice(0, 2000),
    adverse: r.adverse_reactions?.[0]?.slice(0, 2000),
  };
}

const INFO_CACHE_TTL_MS = 90 * DAY_MS;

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
    if (name.length > 100) throw new HttpsError("invalid-argument", "Medication name is too long.");

    const cacheKey = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100);
    const cacheRef = cacheKey ? db.doc(`medicationInfoCache/${cacheKey}`) : null;
    const cached = cacheRef ? await cacheRef.get().catch(() => null) : null;
    if (cached?.exists && Date.now() - (cached.get("generatedAt") as Timestamp).toMillis() < INFO_CACHE_TTL_MS) {
      const c = cached.data()!;
      return { found: true, purpose: c.purpose, sideEffects: c.sideEffects, source: c.source };
    }

    // 1. Look up the label on openFDA (INN/local names are mapped to US names).
    let label: Awaited<ReturnType<typeof fetchLabel>> = null;
    try {
      for (const candidate of lookupNames(name)) {
        label = await fetchLabel(candidate);
        if (label?.indications) break;
      }
    } catch (e) {
      throw new HttpsError("unavailable", "The drug label service is not responding.");
    }

    if (!label?.indications) return { found: false }; // never let the model guess

    // 2. Summarise the label with Gemini.
    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY.value() });
    
    const prompt =
      `Using ONLY the label text below, write for a layperson (reading age ~12) about the medicine "${name}".\n` +
      `Return JSON: {"purpose": string (1-2 sentences), "sideEffects": string[] (max 6, common only, each a short plain phrase)}.\n` +
      `Refer to it only as "${name}" or "this medicine". Never use brand names or other product names from the label. ` +
      `If the text doesn't support something, omit it. No dosing advice.\n\n` +
      `INDICATIONS:\n${label.indications}\n\nADVERSE REACTIONS:\n${label.adverse ?? "n/a"}`;
    let out;
    try {
      out = await generateWithFallback(ai, prompt);
    } catch (e) {
      throw new HttpsError("unavailable", "The AI service is busy. Please try again in a minute.");
    }
    
    // 3. Parse the JSON.
    let parsed: { purpose?: unknown; sideEffects?: unknown };
    try {
      parsed = JSON.parse(out.text ?? "{}");
    } catch (e) {
      console.error("[Medication AI] bad JSON", e, out.text);
      throw new HttpsError("internal", "The AI response could not be read.");
    }

    // Check the shape and size before anything reaches the client or the cache.
    const purpose = typeof parsed.purpose === "string" ? parsed.purpose.trim() : "";
    if (!purpose || purpose.length > 600) throw new HttpsError("internal", "The AI response could not be read.");
    const sideEffects = (Array.isArray(parsed.sideEffects) ? parsed.sideEffects : [])
      .filter((x): x is string => typeof x === "string" && x.trim().length > 0 && x.length <= 120)
      .map((x) => x.trim())
      .slice(0, 6);
    const source = "U.S. FDA drug label (openFDA)";

    if (cacheRef) {
      await cacheRef.set({ purpose, sideEffects, source, generatedAt: Timestamp.now() }).catch(() => undefined);
    }
    return { found: true, purpose, sideEffects, source };
  }
);

export * from "./missedDoses";
export * from "./reminders";
export * from "./suggestions";

