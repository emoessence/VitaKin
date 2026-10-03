//reminderService.ts
import {
    collection,
    doc,
    getDocs,
    query,
    Timestamp,
    updateDoc,
    where,
    writeBatch,
} from "firebase/firestore";
import { Appointment } from "../types/Appointment";
import { Medication } from "../types/Medication";
import {
    Reminder,
    ReminderEntityType,
    ReminderFrequency,
} from "../types/Reminder";
import { db } from "./firebaseConfig";
import { COLLECTIONS, stripUndefined } from "./serviceUtils";

/** Always scope reminder queries by family AND member (security rules). */
export interface ReminderScope {
  familyId: string;
  memberId: string;
}

type MedicationForReminders = Pick<
  Medication,
  "medicationId" | "familyId" | "memberId" | "schedule" | "startDate"
>;
type AppointmentForReminders = Pick<
  Appointment,
  "appointmentId" | "familyId" | "memberId" | "scheduledAt"
>;

function newReminderId(): string {
  return doc(collection(db, COLLECTIONS.reminders)).id;
}

/**
 * Next occurrence of an "HH:mm" time (device local time).
 * dayOfWeek null = next daily occurrence; 0-6 = next such weekday.
 */
function nextOccurrence(
  time: string,
  dayOfWeek: number | null,
  from: Date
): Date {
  const [hours, minutes] = time.split(":").map(Number);
  const date = new Date(from);
  date.setHours(hours, minutes, 0, 0);

  if (dayOfWeek === null) {
    if (date.getTime() <= from.getTime()) date.setDate(date.getDate() + 1);
    return date;
  }
  date.setDate(date.getDate() + ((dayOfWeek - date.getDay() + 7) % 7));
  if (date.getTime() <= from.getTime()) date.setDate(date.getDate() + 7);
  return date;
}

function baseReminder(
  scope: ReminderScope,
  entityType: ReminderEntityType,
  entityId: string,
  scheduledTime: Date,
  frequency: ReminderFrequency,
  offsetBeforeEvent?: number
): Reminder {
  return stripUndefined({
    reminderId: newReminderId(),
    familyId: scope.familyId,
    memberId: scope.memberId,
    entityType,
    entityId,
    scheduledTime: Timestamp.fromDate(scheduledTime),
    deliveryStatus: "pending" as const, // rules require "pending" on create
    frequency,
    offsetBeforeEvent,
    isEnabled: true,
    createdAt: Timestamp.now(),
  });
}

/**
 * One reminder per dose time. Every day (or all 7 days) = one "daily" reminder
 * per time; specific weekdays = one "weekly" reminder per weekday + time.
 * The reminder dispatcher (Cloud Function) must roll scheduledTime forward by
 * 1 day / 7 days after each send, and stop after the medication's endDate.
 */
function buildMedicationReminders(medication: MedicationForReminders): Reminder[] {
  const now = new Date();
  const startDate = medication.startDate.toDate();
  const from = startDate.getTime() > now.getTime() ? startDate : now;
  const scope = { familyId: medication.familyId, memberId: medication.memberId };
  const days = medication.schedule.daysOfWeek;
  const everyDay = !days || days.length === 0 || days.length === 7;

  const reminders: Reminder[] = [];
  for (const time of medication.schedule.times) {
    if (everyDay) {
      reminders.push(
        baseReminder(scope, "medication", medication.medicationId,
          nextOccurrence(time, null, from), "daily")
      );
    } else {
      for (const day of days) {
        reminders.push(
          baseReminder(scope, "medication", medication.medicationId,
            nextOccurrence(time, day, from), "weekly")
        );
      }
    }
  }
  return reminders;
}

/** One-time reminders N minutes before the appointment. Past ones are skipped. */
function buildAppointmentReminders(
  appointment: AppointmentForReminders,
  offsetsMinutes: number[]
): Reminder[] {
  const scope = { familyId: appointment.familyId, memberId: appointment.memberId };
  const eventTime = appointment.scheduledAt.toDate().getTime();
  const now = Date.now();

  return offsetsMinutes
    .map((offset) => ({ offset, time: eventTime - offset * 60_000 }))
    .filter(({ time }) => time > now)
    .map(({ offset, time }) =>
      baseReminder(scope, "appointment", appointment.appointmentId,
        new Date(time), "once", offset)
    );
}

export async function getRemindersForEntity(
  scope: ReminderScope,
  entityType: ReminderEntityType,
  entityId: string
): Promise<Reminder[]> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.reminders),
      where("familyId", "==", scope.familyId),
      where("memberId", "==", scope.memberId),
      where("entityType", "==", entityType),
      where("entityId", "==", entityId)
    )
  );
  return snap.docs.map((d) => d.data() as Reminder);
}

/**
 * Deletes existing reminders for the entity and writes the new ones in one
 * batch. (Overwriting is not possible: clients cannot change deliveryStatus.)
 */
async function replaceReminders(
  scope: ReminderScope,
  entityType: ReminderEntityType,
  entityId: string,
  newReminders: Reminder[]
): Promise<Reminder[]> {
  const existing = await getRemindersForEntity(scope, entityType, entityId);
  const batch = writeBatch(db);
  existing.forEach((r) => batch.delete(doc(db, COLLECTIONS.reminders, r.reminderId)));
  newReminders.forEach((r) =>
    batch.set(doc(db, COLLECTIONS.reminders, r.reminderId), r)
  );
  await batch.commit();
  return newReminders;
}

/** FR7: call after creating a medication, or after changing its schedule. */
export function replaceMedicationReminders(
  medication: MedicationForReminders
): Promise<Reminder[]> {
  return replaceReminders(
    { familyId: medication.familyId, memberId: medication.memberId },
    "medication",
    medication.medicationId,
    buildMedicationReminders(medication)
  );
}

/** FR11: call after creating or rescheduling an appointment. Default: 1 hour before. */
export function replaceAppointmentReminders(
  appointment: AppointmentForReminders,
  offsetsMinutes: number[] = [60]
): Promise<Reminder[]> {
  return replaceReminders(
    { familyId: appointment.familyId, memberId: appointment.memberId },
    "appointment",
    appointment.appointmentId,
    buildAppointmentReminders(appointment, offsetsMinutes)
  );
}

/** Use when a medication is stopped or an appointment is cancelled, completed or deleted. */
export async function deleteRemindersForEntity(
  scope: ReminderScope,
  entityType: ReminderEntityType,
  entityId: string
): Promise<void> {
  await replaceReminders(scope, entityType, entityId, []);
}

export async function setReminderEnabled(
  reminderId: string,
  isEnabled: boolean
): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.reminders, reminderId), { isEnabled });
}