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

/**
 * A dose with no "taken" / "skipped" log becomes "missed" this long after its scheduled time.
 * Keep in step with the Cloud Function that sends missed-dose alerts (FR8).
 */
export const MISSED_GRACE_MS = 30 * 60 * 1000;

export type Frequency = "once" | "twice" | "thrice" | "four";

export const FREQUENCY_OPTIONS: Option<Frequency>[] = [
  { value: "once", label: "Once daily" },
  { value: "twice", label: "Twice daily" },
  { value: "thrice", label: "Three times daily" },
  { value: "four", label: "Four times daily" },
];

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

// ----------------------------------------------------------------------
// Dose (what is taken each time) and strength (from the label, optional)
// ----------------------------------------------------------------------

export type DoseUnit = "tablet" | "capsule" | "puff" | "drop" | "ml" | "unit" | "patch";

const UNIT_LABELS: Record<DoseUnit, { one: string; many: string }> = {
  tablet: { one: "tablet", many: "tablets" },
  capsule: { one: "capsule", many: "capsules" },
  puff: { one: "puff", many: "puffs" },
  drop: { one: "drop", many: "drops" },
  ml: { one: "ml", many: "ml" },
  unit: { one: "unit", many: "units" },
  patch: { one: "patch", many: "patches" },
};

/** Everyday units that make sense for each form. The first one is the default. */
export const UNITS_BY_FORM: Record<MedicationForm, DoseUnit[]> = {
  tablet: ["tablet"],
  capsule: ["capsule"],
  liquid: ["ml", "drop"],
  injection: ["ml", "unit"],
  inhaler: ["puff"],
  other: ["tablet", "capsule", "ml", "drop", "puff", "unit", "patch"],
};

export function unitOptions(form: MedicationForm): Option<DoseUnit>[] {
  return UNITS_BY_FORM[form].map((u) => ({ value: u, label: UNIT_LABELS[u].many }));
}

/** 1, "tablet" -> "1 tablet"; 2 -> "2 tablets"; 10, "ml" -> "10 ml". */
export function formatDose(amount: number, unit: DoseUnit): string {
  const label = amount === 1 ? UNIT_LABELS[unit].one : UNIT_LABELS[unit].many;
  return `${amount} ${label}`;
}

/** Reads "2 tablets" back into parts. Returns null for older values like "500mg". */
export function parseDose(text: string): { amount: string; unit: DoseUnit } | null {
  const match = text.trim().match(/^(\d+(?:[.,]\d+)?)\s*([a-zA-Z]+)$/);
  if (!match) return null;
  const word = match[2].toLowerCase();
  const unit = (Object.keys(UNIT_LABELS) as DoseUnit[]).find(
    (u) => UNIT_LABELS[u].one === word || UNIT_LABELS[u].many === word
  );
  return unit ? { amount: match[1].replace(",", "."), unit } : null;
}

/** "Metformin 500 mg", or just "Metformin" when no strength was entered. */
export function medicationTitle(medication: Pick<Medication, "name" | "strength">): string {
  return medication.strength ? `${medication.name} ${medication.strength}` : medication.name;
}


/** The short line under a medication name, e.g. "1 tablet · After food". */
export function describeMedicationLine(
  medication: Pick<Medication, "dosage" | "instructions">
): string | undefined {
  const parts = [medication.dosage, medication.instructions].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

/** Dose times on `now`'s day, honouring the medication's weekdays, start date and end date. */
export function dosesScheduledToday(med: Medication, now: Date): Date[] {
  const dayStart = new Date(now);
  dayStart.setHours(0, 0, 0, 0);
  if (med.endDate && med.endDate.toDate().getTime() < dayStart.getTime()) return [];

  const days = med.schedule.daysOfWeek;
  if (days && days.length > 0 && !days.includes(now.getDay())) return [];

  // Same rule as the missed-dose Cloud Function: nothing before the medication was added.
  const earliest = Math.max(med.startDate.toDate().getTime(), med.createdAt.toMillis());
  return med.schedule.times
    .map((time) => timeStringToDate(time, now))
    .filter((date) => date.getTime() >= earliest);
}

/** Largest amount accepted per dose. Catches typos such as 9999 tablets; it is not dosing advice. */
export const MAX_AMOUNT_PER_DOSE: Record<DoseUnit, number> = {
  tablet: 20,
  capsule: 20,
  puff: 20,
  drop: 50,
  ml: 100,
  unit: 500,
  patch: 5,
};
