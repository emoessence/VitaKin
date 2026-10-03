//serviceUtils.ts
import { Timestamp } from "firebase/firestore";

export const COLLECTIONS = {
  users: "users",
  familyGroups: "familyGroups",
  familyMembers: "familyMembers",
  familyAccess: "familyAccess",
  medications: "medications",
  appointments: "appointments",
  reminders: "reminders",
  healthRecords: "healthRecords",
  familyHealthHistory: "familyHealthHistory",
} as const;

// Subcollection: medications/{medicationId}/doseLogs/{logId}
export const DOSE_LOGS = "doseLogs";

/**
 * Recursively removes `undefined` values (Firestore rejects them).
 * Timestamps and other class instances are left untouched.
 */
export function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map(stripUndefined) as unknown as T;
  }
  if (
    value !== null &&
    typeof value === "object" &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => [k, stripUndefined(v)])
    ) as T;
  }
  return value;
}

export function toTimestamp(date: Date): Timestamp {
  return Timestamp.fromDate(date);
}