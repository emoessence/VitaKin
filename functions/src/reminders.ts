// functions/src/reminders.ts
// FR7 (medication reminders) and FR11 (appointment / vaccination reminders).
// The client writes Reminder docs (reminderService.ts); this function sends them when due.
import * as logger from "firebase-functions/logger";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { DocumentReference, Timestamp } from "firebase-admin/firestore";
import {
  DAY_MS,
  db,
  FamilyLookup,
  firstName,
  formatWhenMYT,
  mytDayStart,
  REGION,
  TIME_ZONE,
} from "./common";
import { notifyUsers } from "./push";

/** A reminder this late is useless (e.g. after an outage), so it is skipped, not sent. */
const STALE_MS = 15 * 60 * 1000;
const BATCH_LIMIT = 200;
const CONCURRENCY = 10;

interface ReminderDoc {
  familyId: string;
  memberId: string;
  entityType: "medication" | "appointment";
  entityId: string;
  scheduledTime: Timestamp;
  deliveryStatus: "pending" | "sent" | "failed" | "cancelled";
  frequency: "once" | "daily" | "weekly";
  isEnabled: boolean;
}

export const dispatchReminders = onSchedule(
  { schedule: "every 1 minutes", region: REGION, timeZone: TIME_ZONE, timeoutSeconds: 120 },
  async () => {
    // Needs the composite index in firestore.indexes.json.
    const snap = await db
      .collection("reminders")
      .where("deliveryStatus", "==", "pending")
      .where("isEnabled", "==", true)
      .where("scheduledTime", "<=", Timestamp.now())
      .orderBy("scheduledTime")
      .limit(BATCH_LIMIT)
      .get();

    const lookup = new FamilyLookup();
    for (let i = 0; i < snap.docs.length; i += CONCURRENCY) {
      await Promise.all(
        snap.docs.slice(i, i + CONCURRENCY).map((d) =>
          handle(d.ref, lookup).catch((e) => logger.error(`Reminder ${d.id} failed`, e))
        )
      );
    }
    if (snap.size > 0) logger.info(`Processed ${snap.size} due reminders`);
  }
);

async function handle(ref: DocumentReference, lookup: FamilyLookup): Promise<void> {
  // Claim first, in a transaction, so overlapping runs can never send the same reminder twice.
  // Trade-off: if sending then fails, that occurrence is lost (at-most-once, never duplicates).
  const claim = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) return null;
    const r = s.data() as ReminderDoc;
    const now = Date.now();
    const dueAt = r.scheduledTime.toMillis();
    if (r.deliveryStatus !== "pending" || !r.isEnabled || dueAt > now) return null;

    const stale = now - dueAt > STALE_MS;
    if (r.frequency === "once") {
      tx.update(
        ref,
        stale
          ? { deliveryStatus: "failed", failureReason: "stale" }
          : { deliveryStatus: "sent", sentAt: Timestamp.now() }
      );
    } else {
      // Roll forward 1 or 7 days, skipping any occurrences already in the past.
      const step = r.frequency === "daily" ? DAY_MS : 7 * DAY_MS;
      let next = dueAt + step;
      while (next <= now) next += step;
      tx.update(ref, { scheduledTime: Timestamp.fromMillis(next), lastDispatchedAt: Timestamp.now() });
    }
    return { r, dueAt, stale };
  });

  if (!claim || claim.stale) return;
  const { r, dueAt } = claim;

  if (r.entityType === "medication") await sendMedicationReminder(ref, r, dueAt, lookup);
  else await sendAppointmentReminder(ref, r, lookup);
}

const cancel = (ref: DocumentReference) =>
  ref.update({ deliveryStatus: "cancelled", isEnabled: false });

async function sendMedicationReminder(
  ref: DocumentReference,
  r: ReminderDoc,
  dueAt: number,
  lookup: FamilyLookup
): Promise<void> {
  const medSnap = await db.doc(`medications/${r.entityId}`).get();
  if (!medSnap.exists || medSnap.get("status") !== "active") return void (await cancel(ref));

  // Stop after the end date (client rule: endDate before today's start = finished).
  const end = medSnap.get("endDate") as Timestamp | undefined;
  if (end && end.toMillis() < mytDayStart(new Date(dueAt)).getTime()) return void (await cancel(ref));

  // Already taken or skipped early? Don't nag.
  const log = await db.doc(`medications/${r.entityId}/doseLogs/${r.entityId}_${dueAt}`).get();
  if (log.exists && ["taken", "skipped"].includes(log.get("status"))) return;

  const member = await lookup.member(r.memberId);
  const recipients = await lookup.reminderRecipients(r.familyId, r.memberId);
  const dose = `${medSnap.get("name")} ${medSnap.get("dosage")}`;

  await notifyUsers(recipients, (uid) => ({
    title: "Medication reminder",
    body:
      member?.linkedUserId === uid
        ? `Time to take ${dose}.`
        : `Time for ${firstName(member?.name ?? "your family member")} to take ${dose}.`,
    data: { type: "medication", medicationId: r.entityId, memberId: r.memberId },
  }));
}

async function sendAppointmentReminder(
  ref: DocumentReference,
  r: ReminderDoc,
  lookup: FamilyLookup
): Promise<void> {
  const aSnap = await db.doc(`appointments/${r.entityId}`).get();
  if (!aSnap.exists || aSnap.get("status") !== "upcoming") return void (await cancel(ref));

  const at = (aSnap.get("scheduledAt") as Timestamp).toDate();
  if (at.getTime() <= Date.now()) return; // already started

  const member = await lookup.member(r.memberId);
  const recipients = await lookup.reminderRecipients(r.familyId, r.memberId);
  const title = aSnap.get("title") as string;
  const vaccination = aSnap.get("type") === "vaccination";

  const delivered = await notifyUsers(recipients, (uid) => ({
    title: vaccination ? "Vaccination reminder" : "Appointment reminder",
    body:
      member?.linkedUserId === uid
        ? `${title} · ${formatWhenMYT(at)}`
        : `${firstName(member?.name ?? "Family member")}: ${title} · ${formatWhenMYT(at)}`,
    data: { type: "appointment", appointmentId: r.entityId, memberId: r.memberId },
  }));

  // One-time reminders: record that nobody could be reached.
  if (delivered === 0) await ref.update({ deliveryStatus: "failed", failureReason: "no-device" });
}
