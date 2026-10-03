//FamilyMember.ts
import { Timestamp } from "firebase/firestore";

export type AccountType = "caregiver" | "dependent";
export type LinkStatus = "linked" | "pending" | "none";

export interface FamilyMember {
  memberId: string;
  familyId: string;
  name: string;
  dateOfBirth: Timestamp;
  relationship: string;
  photoUrl?: string;
  accountType: AccountType;
  linkedUserId?: string; // optional - dependent may have no login
  linkStatus: LinkStatus;
}