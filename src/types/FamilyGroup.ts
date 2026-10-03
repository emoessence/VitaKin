//FamilyGroup.ts
import { Timestamp } from "firebase/firestore";

export interface FamilyGroup {
  familyId: string;
  createdBy: string; // userId of creator
  createdAt: Timestamp;
}