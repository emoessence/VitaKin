// functions/src/missedDoses.ts
// FR8: when a dose has no "taken"/"skipped" log 30 minutes after its time, write a "missed"
// log and alert every caregiver in the family.
import * as logger from "firebase-functions/logger";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { QueryDocumentSnapshot, Timestamp } from "firebase-admin/firestore";
import {
  DAY_MS,
  db,
  FamilyLookup,
  firstName,
  formatTimeMYT,
  MISSED_GRACE_MS,
  MYT_OFFSET_MS,
  mytDayStart,
  REGION,
  TIME_ZONE,
} from "./common";
import { notifyUsers } from "./push";

/** Doses missed longer ago than this are not announced (e.g. after an outage). */
const MAX_ALERT_AGE_MS = 3 * 60 * 60 * 1000;
const ALREADY_EXISTS = 6; // gRPC code

export const checkMissedDoses = onSchedule(
  { schedule: "every 5 minutes", region: REGION, timeZone: TIME_ZONE, timeoutSeconds: 300 },
  async () => {
    const now = Date.now();
    const meds = await db.collection("medications").where("status", "==", "active").get();
    const lookup = new FamilyLookup();
    let created = 0;
    for (const doc of meds.docs) {
      try {
        created += await processMedication(doc, now, lookup);
      } catch (e) {
        logger.error(`Missed-dose check failed for ${doc.id}`, e);
      }
    }
    if (created > 0) logger.info(`Recorded ${created} missed doses`);
  }
);

/** Dose instants (UTC ms) that are past the grace period but still recent enough to announce. */
function candidateDoses(med: FirebaseFirestore.DocumentData, now: number): number[] {
  const times: string[] = med.schedule?.times ?? [];
  const days: number[] | undefined = med.schedule?.daysOfWeek;
  const startsAt = (med.startDate as Timestamp).toMillis();
  const createdAt = (med.createdAt as Timestamp | undefined)?.toMillis() ?? 0;
  const end = med.endDate as Timestamp | undefined;

  const out: number[] = [];
  // Today and yesterday (Malaysian days), because the look-back can cross midnight.
  for (const day of [mytDayStart(new Date(now)), mytDayStart(new Date(now - DAY_MS))]) {
    if (end && end.toMillis() < day.getTime()) continue;
    const weekday = new Date(day.getTime() + MYT_OFFSET_MS).getUTCDay();
    if (days && days.length > 0 && !days.includes(weekday)) continue;
    for (const t of times) {
      const [h, m] = t.split(":").map(Number);
      const at = day.getTime() + (h * 60 + m) * 60_000;
      if (at < startsAt || at < createdAt) continue; // same rules as the app and notifications screen
      const age = now - at;
      if (age > MISSED_GRACE_MS && age <= MAX_ALERT_AGE_MS) out.push(at);
    }
  }
  return out;
}

async function processMedication(doc: QueryDocumentSnapshot, now: number, lookup: FamilyLookup): Promise<number> {
  const med = doc.data();
  const candidates = candidateDoses(med, now);
  if (candidates.length === 0) return 0;

  // Same ID format as medicationService.doseLogId, so a late "Mark as taken" overwrites our log.
  const refs = candidates.map((at) => doc.ref.collection("doseLogs").doc(`${doc.id}_${at}`));
  const existing = await db.getAll(...refs);

  let created = 0;
  for (let i = 0; i < candidates.length; i++) {
    if (existing[i].exists) continue; // taken, skipped, or already recorded as missed

    const batch = db.batch();
    batch.create(refs[i], {
      logId: refs[i].id,
      medicationId: doc.id,
      familyId: med.familyId,
      memberId: med.memberId,
      scheduledTime: Timestamp.fromMillis(candidates[i]),
      status: "missed",
      autoCreated: true,
    });
    if (!med.hasDoseHistory) batch.update(doc.ref, { hasDoseHistory: true });

    try {
      await batch.commit();
    } catch (e) {
      // The user logged the dose between our check and our write: nothing to do.
      if ((e as { code?: number }).code === ALREADY_EXISTS) continue;
      throw e;
    }
    created++;

    const member = await lookup.member(med.memberId);
    const caregivers = await lookup.caregivers(med.familyId);
    const dose = `${med.name} ${med.dosage}`;
    const time = formatTimeMYT(new Date(candidates[i]));
    await notifyUsers(caregivers, (uid) => ({
      title: "Missed medication",
      body:
        member?.linkedUserId === uid
          ? `You missed ${dose} (${time}).`
          : `${firstName(member?.name ?? "A family member")} missed ${dose} (${time}).`,
      data: { type: "missed", medicationId: doc.id, memberId: med.memberId },
    }));
  }
  return created;
}
