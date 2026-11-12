// functions/src/accountDeletion.ts
// "Delete my account" (PDPA / App Store). Re-runnable: if it fails part way, the user can try again.
//  - Family owner: the whole family group is deleted (every profile, record and invite in it).
//    Blocked while other people still have accounts in it, because deleting would remove their data.
//  - Anyone else: their own profile and records are deleted; the rest of the family is untouched.
// Then per-user data (user doc, push tokens, invite attempts) and finally the Firebase Auth account.
import { getAuth } from "firebase-admin/auth";
import { BulkWriter, FieldValue } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { db, REGION } from "./common";

/** Keep in step with DATA_COLLECTIONS in index.ts (plus dismissedSuggestions). */
const FAMILY_DATA = [
  "medications", // recursiveDelete also removes doseLogs
  "appointments",
  "reminders",
  "healthRecords",
  "familyHealthHistory",
  "dismissedSuggestions",
];

const RECENT_LOGIN_SECONDS = 5 * 60;

async function deleteWhere(writer: BulkWriter, q: FirebaseFirestore.Query): Promise<void> {
  const snap = await q.get();
  await Promise.all(snap.docs.map((d) => db.recursiveDelete(d.ref, writer)));
}

async function deleteFamily(familyId: string, uid: string, writer: BulkWriter): Promise<void> {
  const access = await db.collection("familyAccess").where("familyId", "==", familyId).get();
  if (access.docs.some((d) => d.get("userId") !== uid)) {
    throw new HttpsError(
      "failed-precondition",
      "Your family group still has other people with accounts. Unlink them in Manage family access first, then try again."
    );
  }
  for (const name of [...FAMILY_DATA, "invites", "familyMembers"]) {
    await deleteWhere(writer, db.collection(name).where("familyId", "==", familyId));
  }
  await db.recursiveDelete(db.doc(`familyGroups/${familyId}`), writer);
  await writer.flush();
}

async function leaveFamily(familyId: string, uid: string, writer: BulkWriter): Promise<void> {
  const members = await db
    .collection("familyMembers")
    .where("familyId", "==", familyId)
    .where("linkedUserId", "==", uid)
    .get();
  for (const m of members.docs) {
    for (const name of FAMILY_DATA) {
      await deleteWhere(
        writer,
        db.collection(name).where("familyId", "==", familyId).where("memberId", "==", m.id)
      );
    }
    await writer.flush();
    await m.ref.delete();
  }
}

/** Everything keyed by the user id rather than the family. Safe to repeat. */
async function cleanupUser(uid: string, writer: BulkWriter): Promise<void> {
  const ops: Promise<unknown>[] = [];

  // Things this person added for others stay, but no longer name them.
  (await db.collection("appointments").where("createdBy", "==", uid).get()).forEach((d) =>
    ops.push(writer.update(d.ref, { createdBy: "deleted-user", createdByName: "Former member" }))
  );
  (await db.collection("dismissedSuggestions").where("dismissedBy", "==", uid).get()).forEach((d) =>
    ops.push(writer.update(d.ref, { dismissedBy: FieldValue.delete() }))
  );

  // Invites they created, accepted or cancelled. A profile waiting on one of their open codes is released.
  const seen = new Set<string>();
  for (const field of ["createdBy", "acceptedBy", "revokedBy"]) {
    const snap = await db.collection("invites").where(field, "==", uid).get();
    for (const d of snap.docs) {
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      const memberId = d.get("memberId") as string | null;
      if (d.get("status") === "open" && memberId) {
        const m = await db.doc(`familyMembers/${memberId}`).get();
        if (m.exists && m.get("linkStatus") === "pending") ops.push(writer.update(m.ref, { linkStatus: "none" }));
      }
      ops.push(writer.delete(d.ref));
    }
  }

  (await db.collection("pushTokens").where("userId", "==", uid).get()).forEach((d) =>
    ops.push(writer.delete(d.ref))
  );
  ops.push(writer.delete(db.doc(`inviteAttempts/${uid}`)), writer.delete(db.doc(`users/${uid}`)));

  await writer.flush();
  await Promise.all(ops);
}

export const deleteAccount = onCall(
  { region: REGION, timeoutSeconds: 540, memory: "512MiB" },
  async (req) => {
    const uid = req.auth?.uid;
    if (!uid) throw new HttpsError("unauthenticated", "Please log in.");
    if (req.data?.confirm !== true) throw new HttpsError("invalid-argument", "Deletion was not confirmed.");

    // The app re-asks for the password and refreshes the token just before calling.
    const authTime = Number(req.auth?.token?.auth_time ?? 0);
    if (Date.now() / 1000 - authTime > RECENT_LOGIN_SECONDS) {
      throw new HttpsError("failed-precondition", "For your security, please enter your password again.");
    }

    const writer = db.bulkWriter();
    try {
      const accessDocs = await db.collection("familyAccess").where("userId", "==", uid).get();
      for (const access of accessDocs.docs) {
        const familyId = access.get("familyId") as string;
        const family = await db.doc(`familyGroups/${familyId}`).get();
        // A missing group means an earlier attempt already removed it; finish the cleanup.
        if (!family.exists || family.get("createdBy") === uid) await deleteFamily(familyId, uid, writer);
        else await leaveFamily(familyId, uid, writer);
        await access.ref.delete(); // last, so a failed run still finds the family on retry
      }

      await cleanupUser(uid, writer);

      try {
        await getAuth().deleteUser(uid);
      } catch (e) {
        if ((e as { code?: string }).code !== "auth/user-not-found") throw e;
      }
      logger.info("Account deleted");
      return { ok: true };
    } catch (e) {
      if (e instanceof HttpsError) throw e;
      logger.error("Account deletion failed", e);
      throw new HttpsError("internal", "We could not finish deleting your account. Please try again.");
    } finally {
      await writer.close().catch(() => undefined);
    }
  }
);
