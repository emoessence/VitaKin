//src/utils/medication.ts
import type { Option } from "@/components/OptionGroup";
import type { Medication, MedicationForm, MedicationSchedule } from "@/types/Medication";
import { formatTimeOfDay, timeStringToDate } from "@/utils/date";

export const FORM_OPTIONS: Option<MedicationForm>[] = [
  { value: "tablet", label: "Tablet" },
  { value: "capsule", label: "Capsule" },
  { value: "liquid", label: "Liquid" },
  { value: "injection", label: "Injection" },
  { value: "inhaler", label: "Inhaler" },
  { value: "other", label: "Other" },
];

export function formLabel(form: MedicationForm): string {
  return FORM_OPTIONS.find((o) => o.value === form)?.label ?? "Other";
}

/** Stored in Medication.instructions. */
export const FOOD_OPTIONS: Option<string>[] = ["Before food", "After food", "With food", "Any time"].map(
  (value) => ({ value, label: value })
);

export type Frequency = "once" | "twice" | "thrice" | "four";

export const FREQUENCY_OPTIONS: Option<Frequency>[] = [
  { value: "once", label: "Once daily" },
  { value: "twice", label: "Twice daily" },
  { value: "thrice", label: "Three times daily" },
  { value: "four", label: "Four times daily" },
];

/**
 * A dose with no "taken" / "skipped" log becomes "missed" this long after its scheduled time.
 * Keep in step with the Cloud Function that sends missed-dose alerts (FR8).
 */
export const MISSED_GRACE_MS = 30 * 60 * 1000;

const DEFAULT_TIMES: Record<Frequency, string[]> = {
  once: ["08:00"],
  twice: ["08:00", "20:00"],
  thrice: ["08:00", "14:00", "20:00"],
  four: ["08:00", "12:00", "16:00", "20:00"],
};

export function frequencyCount(frequency: Frequency): number {
  return DEFAULT_TIMES[frequency].length;
}

export function frequencyFromCount(count: number): Frequency {
  if (count <= 1) return "once";
  if (count === 2) return "twice";
  if (count === 3) return "thrice";
  return "four";
}

export function defaultTimes(frequency: Frequency): Date[] {
  return DEFAULT_TIMES[frequency].map((t) => timeStringToDate(t));
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "8:00 AM, 8:00 PM daily" or "8:00 AM on Mon, Wed". */
export function describeSchedule(schedule: MedicationSchedule): string {
  const times = [...schedule.times]
    .sort()
    .map((t) => formatTimeOfDay(timeStringToDate(t)))
    .join(", ");
  const days = schedule.daysOfWeek;
  if (!days || days.length === 0 || days.length === 7) return `${times} daily`;
  const names = [...days].sort((a, b) => a - b).map((d) => DAY_NAMES[d]);
  return `${times} on ${names.join(", ")}`;
}

/** The short line under a medication name, e.g. "Tablet · After food". */
export function describeMedicationLine(
  medication: Pick<Medication, "form" | "instructions">
): string | undefined {
  const parts = [medication.form ? formLabel(medication.form) : undefined, medication.instructions].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

/** Dose times on `now`'s day, honouring the medication's weekdays, start date and end date. */
export function dosesScheduledToday(med: Medication, now: Date): Date[] {
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  if (med.endDate && med.endDate.toDate().getTime() < dayStart.getTime()) return [];

  const days = med.schedule.daysOfWeek;
  if (days && days.length > 0 && !days.includes(now.getDay())) return [];

  const startsAt = med.startDate.toDate().getTime();
  return med.schedule.times
    .map((time) => timeStringToDate(time, now))
    .filter((date) => date.getTime() >= startsAt);
}