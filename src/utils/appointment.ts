//src/utils/appointment.ts
import type { Option } from "@/components/OptionGroup";
import type { Reminder } from "@/types/Reminder";
import { formatTimeOfDay } from "@/utils/date";

/** Values are minutes before the appointment, as strings ("none" = no reminder). */
export const REMINDER_OPTIONS: Option<string>[] = [
  { value: "none", label: "No reminder" },
  { value: "30", label: "30 minutes before" },
  { value: "60", label: "1 hour before" },
  { value: "1440", label: "1 day before" },
  { value: "2880", label: "2 days before" },
];

/** Matches the Figma ("1 day before"). */
export const DEFAULT_REMINDER = "1440";

/** "1 day before", "3 hours before"... */
export function describeReminder(minutes: number): string {
  const known = REMINDER_OPTIONS.find((o) => o.value === String(minutes));
  if (known) return known.label;
  if (minutes % 1440 === 0) return `${minutes / 1440} days before`;
  if (minutes % 60 === 0) return `${minutes / 60} hours before`;
  return `${minutes} minutes before`;
}

/** The offset (minutes) the appointment's reminders were created with, if any. */
export function reminderOffsetOf(reminders: Reminder[]): number | undefined {
  return reminders.find((r) => r.offsetBeforeEvent !== undefined)?.offsetBeforeEvent;
}

/** Date from one picker + time from another -> one Date. */
export function combineDateAndTime(date: Date, time: Date): Date {
  const result = new Date(date);
  result.setHours(time.getHours(), time.getMinutes(), 0, 0);
  return result;
}

/** "Thu, 14 Aug · 2:00 PM" */
export function formatWhen(date: Date): string {
  const day = date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
  return `${day} · ${formatTimeOfDay(date)}`;
}

/** "Thursday 14 August at 2:00 PM" - for screen readers, which can read "·" aloud as "middle dot". */
export function formatSpokenWhen(date: Date): string {
  const day = date.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  return `${day} at ${formatTimeOfDay(date)}`;
}