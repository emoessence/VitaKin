//HealthRecords.ts
import { Timestamp } from "firebase/firestore";

export type HealthIndicatorType = "bloodPressure" | "heartRate" | "bloodGlucose";

interface HealthRecordBase {
  recordId: string;
  familyId: string; // denormalised for Firestore Security Rules
  memberId: string;
  recordedAt: Timestamp; // only same-day readings can be edited or deleted
  notes?: string;
}

export interface BloodPressureRecord extends HealthRecordBase {
  type: "bloodPressure";
  systolic: number;
  diastolic: number;
  unit: "mmHg";
}

export interface HeartRateRecord extends HealthRecordBase {
  type: "heartRate";
  value: number;
  unit: "bpm";
}

export interface BloodGlucoseRecord extends HealthRecordBase {
  type: "bloodGlucose";
  value: number;
  unit: "mmol/L" | "mg/dL";
}

// Discriminated union on `type`
export type HealthRecord =
  | BloodPressureRecord
  | HeartRateRecord
  | BloodGlucoseRecord;