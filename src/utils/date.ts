//src/utils/date.ts
export function formatDate(date: Date): string {
  return date.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
}

export function ageFromDate(date: Date, now: Date = new Date()): number {
  let age = now.getFullYear() - date.getFullYear();
  const hadBirthday =
    now.getMonth() > date.getMonth() ||
    (now.getMonth() === date.getMonth() && now.getDate() >= date.getDate());
  if (!hadBirthday) age -= 1;
  return Math.max(age, 0);
}

export function formatDateShort(date: Date): string {
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function formatTimeOfDay(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** "08:00" -> a Date (on `base`'s day) at that time. DEVICE-local: only for time pickers, never for dose instants. */
export function timeStringToDate(time: string, base: Date = new Date()): Date {
  const [hours, minutes] = time.split(":").map(Number);
  const date = new Date(base);
  date.setHours(hours, minutes, 0, 0);
  return date;
}

/** Date -> 24h "HH:mm", the format MedicationSchedule uses. Reads the picker's device-local digits. */
export function dateToTimeString(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** "Today", "Yesterday", otherwise a short date. */
export function formatDayLabel(date: Date, now: Date = new Date()): string {
  if (date.toDateString() === now.toDateString()) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return formatDateShort(date);
}

// ----------------------------------------------------------------------
// Malaysia time (MYT, UTC+8, no daylight saving).
// The Cloud Functions (functions/src/common.ts) schedule and check doses in MYT, so the
// client must compute dose instants the same way or dose-log IDs (medId_timestamp) will not
// match when the phone is in another timezone. Same assumption as healthService.ts.
// ----------------------------------------------------------------------

export const DAY_MS = 86_400_000;
export const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;

/** The UTC instant at which the Malaysian calendar day containing `d` starts. */
export function mytDayStart(d: Date): Date {
  return new Date(Math.floor((d.getTime() + MYT_OFFSET_MS) / DAY_MS) * DAY_MS - MYT_OFFSET_MS);
}

/** 0-6 (Sun-Sat) in Malaysia. */
export function mytWeekday(d: Date): number {
  return new Date(d.getTime() + MYT_OFFSET_MS).getUTCDay();
}

/** "08:00" on the Malaysian day containing `base`, as a real instant. */
export function mytTimeOnDay(time: string, base: Date = new Date()): Date {
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(mytDayStart(base).getTime() + (hours * 60 + minutes) * 60_000);
}

/** Clock time of an instant as shown in Malaysia, e.g. "8:00 am". Use for dose times. */
export function formatTimeOfDayMYT(date: Date): string {
  return new Date(date.getTime() + MYT_OFFSET_MS).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC", // the offset is already applied, so read it back as UTC
  });
}

/** The calendar date the user picked (device-local Y/M/D) -> the start of that day in Malaysia. */
export function localDateToMytDayStart(d: Date): Date {
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - MYT_OFFSET_MS);
}

/** Inverse of localDateToMytDayStart, for filling a date picker. */
export function mytDayStartToLocalDate(d: Date): Date {
  const s = new Date(d.getTime() + MYT_OFFSET_MS);
  return new Date(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
}