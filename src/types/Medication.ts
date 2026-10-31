//Medication.ts
import { Timestamp } from "firebase/firestore";

export type MedicationStatus = "active" | "stopped";
export type MedicationForm = "tablet" | "capsule" | "liquid" | "injection" | "inhaler" | "other";

export interface MedicationSchedule {
  times: string[]; // 24h "HH:mm", e.g. ["08:00", "20:00"]
  daysOfWeek?: number[]; // 0-6 (Sun-Sat); omitted = every day
}

export interface Medication {
  medicationId: string;
  familyId: string; // denormalised for Firestore Security Rules
  memberId: string;
  name: string;
  //dosage: string; // e.g. "500 mg", "2 tablets"
  dosage: string; // what is taken each time, in everyday units, e.g. "1 tablet", "2 puffs", "10 ml"
  strength?: string; // optional, from the label, e.g. "500 mg"
  instructions?: string; // food timing, e.g. "After food"
  form?: MedicationForm; // Add / Edit medication form
  notes?: string; // free-text notes
  schedule: MedicationSchedule;
  startDate: Timestamp;
  endDate?: Timestamp;
  status: MedicationStatus;
  hasDoseHistory: boolean; // only medications without history can be deleted
  // AI-assisted info (FR5), cached to avoid repeated API calls
  purpose?: string;
  sideEffects?: string[];
  aiSource?: string; // trusted source the AI info was grounded in
  aiInfoGeneratedAt?: Timestamp;
  createdAt: Timestamp;
}

export type DoseStatus = "taken" | "missed" | "skipped";

// Subcollection: medications/{medicationId}/doseLogs/{logId}
export interface MedicationDoseLog {
  logId: string;
  medicationId: string;
  familyId: string;
  memberId: string;
  scheduledTime: Timestamp;
  takenAt?: Timestamp;
  status: DoseStatus;
}