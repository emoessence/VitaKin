// functions/src/index.ts
import { initializeApp } from "firebase-admin/app";
import {
  getFirestore,
  Timestamp,
  type DocumentReference,
} from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { randomInt } from "node:crypto";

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
export const createInvite = onCall({region: REGION}, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Please log in.");

  const {familyId, role, memberId} = (request.data ?? {}) as {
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
    open.forEach((d) => batch.update(d.ref, {status: "revoked"}));
  }

  let code = makeCode();
  for (let i = 0; i < 5 && (await db.doc(`invites/${code}`).get()).exists; i++) code = makeCode();

  const expiresAt = Timestamp.fromMillis(Date.now() + INVITE_TTL_MS);
  batch.create(db.doc(`invites/${code}`), {
    code,
    familyId,
    role,
    ...(memberId ? {memberId} : {}),
    createdBy: uid,
    createdAt: Timestamp.now(),
    expiresAt,
    status: "open",
  });
  if (memberRef) batch.update(memberRef, {linkStatus: "pending"});
  await batch.commit();

  return {code, expiresAt: expiresAt.toMillis()};
});

/**
 * The signed-in user redeems a code. In ONE transaction: grant familyAccess,
 * link the member (dependent invites) and mark the invite used.
 */
export const acceptInvite = onCall({region: REGION}, async (request) => {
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

    const existing = await tx.get(db.collection("familyAccess").where("userId", "==", uid).limit(1));
    if (!existing.empty) {
      throw new HttpsError("failed-precondition", "You already belong to a family group.");
    }

    let memberRef: DocumentReference | null = null;
    if (invite.role === "dependent") {
      memberRef = db.doc(`familyMembers/${invite.memberId}`);
      const member = await tx.get(memberRef);
      if (!member.exists || member.data()?.linkStatus === "linked") return null;
    }

    const accessId = `${invite.familyId}_${uid}`;
    tx.set(db.doc(`familyAccess/${accessId}`), {
      accessId,
      familyId: invite.familyId,
      userId: uid,
      accessRole: invite.role,
      grantedAt: Timestamp.now(),
    });
    if (memberRef) tx.update(memberRef, {linkedUserId: uid, linkStatus: "linked"});
    tx.update(inviteRef, {status: "accepted", acceptedBy: uid, acceptedAt: Timestamp.now()});
    return {familyId: invite.familyId as string, role: invite.role as Role};
  });

  if (!result) return fail();
  await attemptsRef.delete().catch(() => undefined);
  return result;
});
