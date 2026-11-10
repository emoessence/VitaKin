//FamilyMember.ts
import { Timestamp } from "firebase/firestore";

export type LinkStatus = "linked" | "pending" | "none";
export type Sex = "female" | "male" | "unspecified";

/**
 * No role is stored here. An unlinked profile (no linkedUserId) is always a managed dependent.
 * For a linked profile, the role is FamilyAccess.accessRole for that linkedUserId.
 */
export interface FamilyMember {
  memberId: string;
  familyId: string;
  name: string;
  dateOfBirth: Timestamp;
  sex?: Sex;
  relationship: string;
  photoUrl?: string;
  linkedUserId?: string; // optional - dependent may have no login
  linkStatus: LinkStatus;
}