//FamilyHealthHistory.ts
import { Timestamp } from "firebase/firestore";

export type HereditaryCondition =
  | "diabetes"
  | "heartDisease"
  | "hypertension"
  | "cancer"
  | "asthmaRespiratory"
  | "allergies"
  | "other";

export interface FamilyHealthHistory {
  historyId: string;
  familyId: string; // denormalised for Firestore Security Rules
  memberId: string; // member whose history this is
  condition: HereditaryCondition;
  customConditionName?: string; // required when condition === "other"
  affectedRelative?: string; // e.g. "Father", "Maternal grandmother"
  ageAtDiagnosis?: number;
  notes?: string;
  createdAt: Timestamp;
}