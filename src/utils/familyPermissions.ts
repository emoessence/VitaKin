//src/utils/familyPermissions.ts
import type { FamilyAccess } from "@/types/FamilyAccess";
import type { FamilyGroup } from "@/types/FamilyGroup";

export interface FamilyPermissions {
  isCreator: boolean;
  canViewFamilyMembers: boolean;
  canInviteCaregivers: boolean;
  canInviteDependents: boolean;
  canManageFamilyAccess: boolean;
}

const NONE: FamilyPermissions = {
  isCreator: false,
  canViewFamilyMembers: false,
  canInviteCaregivers: false,
  canInviteDependents: false,
  canManageFamilyAccess: false,
};

/** UX only. The same rules are enforced by Cloud Functions and firestore.rules. */
export function getFamilyPermissions(
  family: FamilyGroup | null | undefined,
  access: FamilyAccess | null | undefined
): FamilyPermissions {
  if (!family || !access || access.familyId !== family.familyId || access.accessRole !== "caregiver") return NONE;
  const isCreator = family.createdBy === access.userId;
  return {
    isCreator,
    canViewFamilyMembers: true,
    canInviteCaregivers: isCreator,
    canInviteDependents: true,
    canManageFamilyAccess: isCreator,
  };
}