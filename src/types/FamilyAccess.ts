//FamilyAccess.ts
import { Timestamp } from "firebase/firestore";

export type AccessRole = "caregiver" | "dependent";

export interface FamilyAccess {
  accessId: string;
  familyId: string;
  userId: string;
  accessRole: AccessRole;
  grantedAt: Timestamp;
}