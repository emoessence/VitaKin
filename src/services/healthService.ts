//healthService.ts
import {
    collection,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    limit,
    orderBy,
    query,
    QueryConstraint,
    setDoc,
    Timestamp,
    updateDoc,
    where,
} from "firebase/firestore";
import { HealthIndicatorType, HealthRecord } from "../types/HealthRecord";
import { db } from "./firebaseConfig";
import { COLLECTIONS, stripUndefined } from "./serviceUtils";

type CreateBase = {
  familyId: string;
  memberId: string;
  recordedAt?: Date; // defaults to now
  notes?: string;
};

export type CreateHealthRecordInput =
  | (CreateBase & { type: "bloodPressure"; systolic: number; diastolic: number })
  | (CreateBase & { type: "heartRate"; value: number })
  | (CreateBase & {
      type: "bloodGlucose";
      value: number;
      unit?: "mmol/L" | "mg/dL"; // defaults to mmol/L
    });

export interface UpdateHealthRecordInput {
  systolic?: number;
  diastolic?: number;
  value?: number;
  unit?: "mmol/L" | "mg/dL";
  notes?: string;
  recordedAt?: Date;
}

/** Trend periods from the Health Monitoring wireframe. */
export type ChartPeriod = "7d" | "30d" | "3m";

function assertPositive(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} must be a number greater than 0.`);
  }
}

export function getPeriodStart(period: ChartPeriod, now = new Date()): Date {
  const start = new Date(now);
  if (period === "7d") start.setDate(start.getDate() - 7);
  else if (period === "30d") start.setDate(start.getDate() - 30);
  else start.setMonth(start.getMonth() - 3);
  return start;
}

/** Malaysia is UTC+8, matching the "same day" check in firestore.rules. */
const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function mytDayIndex(date: Date): number {
  return Math.floor((date.getTime() + MYT_OFFSET_MS) / DAY_MS);
}

/**
 * Mirrors the security rule: only readings recorded today can be edited or
 * deleted. Use this to show or hide edit controls in the UI.
 */
export function isRecordEditable(record: Pick<HealthRecord, "recordedAt">): boolean {
  return mytDayIndex(record.recordedAt.toDate()) === mytDayIndex(new Date());
}

/** FR12: record a health indicator reading. */
export async function createHealthRecord(
  input: CreateHealthRecordInput
): Promise<HealthRecord> {
  const ref = doc(collection(db, COLLECTIONS.healthRecords));
  const base = {
    recordId: ref.id,
    familyId: input.familyId,
    memberId: input.memberId,
    recordedAt: Timestamp.fromDate(input.recordedAt ?? new Date()),
    notes: input.notes?.trim() || undefined,
  };

  let record: HealthRecord;
  switch (input.type) {
    case "bloodPressure":
      assertPositive(input.systolic, "Systolic pressure");
      assertPositive(input.diastolic, "Diastolic pressure");
      if (input.systolic <= input.diastolic) {
        throw new Error("Systolic pressure must be higher than diastolic pressure.");
      }
      record = {
        ...base,
        type: "bloodPressure",
        systolic: input.systolic,
        diastolic: input.diastolic,
        unit: "mmHg",
      };
      break;
    case "heartRate":
      assertPositive(input.value, "Heart rate");
      record = { ...base, type: "heartRate", value: input.value, unit: "bpm" };
      break;
    case "bloodGlucose":
      assertPositive(input.value, "Blood glucose");
      record = {
        ...base,
        type: "bloodGlucose",
        value: input.value,
        unit: input.unit ?? "mmol/L",
      };
      break;
  }

  await setDoc(ref, stripUndefined(record));
  return record;
}

export async function getHealthRecord(
  recordId: string
): Promise<HealthRecord | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.healthRecords, recordId));
  return snap.exists() ? (snap.data() as HealthRecord) : null;
}

/**
 * Readings for one indicator over a period, newest first (FR13 charts).
 * Always scoped to familyId + memberId so dependents can read their own data.
 */
export async function getHealthRecords(
  familyId: string,
  memberId: string,
  type: HealthIndicatorType,
  period: ChartPeriod
): Promise<HealthRecord[]> {
  const constraints: QueryConstraint[] = [
    where("familyId", "==", familyId),
    where("memberId", "==", memberId),
    where("type", "==", type),
    where("recordedAt", ">=", Timestamp.fromDate(getPeriodStart(period))),
    orderBy("recordedAt", "desc"),
  ];
  const snap = await getDocs(
    query(collection(db, COLLECTIONS.healthRecords), ...constraints)
  );
  return snap.docs.map((d) => d.data() as HealthRecord);
}

/** Most recent reading, for the indicator summary cards. */
export async function getLatestHealthRecord(
  familyId: string,
  memberId: string,
  type: HealthIndicatorType
): Promise<HealthRecord | null> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.healthRecords),
      where("familyId", "==", familyId),
      where("memberId", "==", memberId),
      where("type", "==", type),
      orderBy("recordedAt", "desc"),
      limit(1)
    )
  );
  return snap.empty ? null : (snap.docs[0].data() as HealthRecord);
}

/** Security rules only allow this for readings recorded today. */
export async function updateHealthRecord(
  recordId: string,
  updates: UpdateHealthRecordInput
): Promise<void> {
  if (updates.systolic !== undefined) assertPositive(updates.systolic, "Systolic pressure");
  if (updates.diastolic !== undefined) assertPositive(updates.diastolic, "Diastolic pressure");
  if (updates.value !== undefined) assertPositive(updates.value, "Value");
  if (
    updates.systolic !== undefined &&
    updates.diastolic !== undefined &&
    updates.systolic <= updates.diastolic
  ) {
    throw new Error("Systolic pressure must be higher than diastolic pressure.");
  }

  await updateDoc(
    doc(db, COLLECTIONS.healthRecords, recordId),
    stripUndefined({
      systolic: updates.systolic,
      diastolic: updates.diastolic,
      value: updates.value,
      unit: updates.unit,
      notes: updates.notes?.trim(),
      recordedAt: updates.recordedAt
        ? Timestamp.fromDate(updates.recordedAt)
        : undefined,
    })
  );
}

/** Security rules only allow this for readings recorded today. */
export async function deleteHealthRecord(recordId: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTIONS.healthRecords, recordId));
}