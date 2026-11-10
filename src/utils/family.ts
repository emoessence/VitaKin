//src/utils/family.ts
import type { AccessRole } from "@/types/FamilyAccess";
import type { FamilyGroup } from "@/types/FamilyGroup";
import type { FamilyMember, Sex } from "@/types/FamilyMember";

/** Matches the care-recipient categories used in the Kano questionnaire. */
export const RELATIONSHIP_OPTIONS = [
  "Parent",
  "Spouse",
  "Child",
  "Sibling",
  "Grandparent",
  "Other relative",
].map((value) => ({ value, label: value }));

/** "Prefer not to say" means sex-specific suggestions (e.g. cervical screening) are not shown. */
export const SEX_OPTIONS: { value: Sex; label: string }[] = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "unspecified", label: "Prefer not to say" },
];

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

/** The member profile linked to the family group's creator (needs the caregiver-only member list). */
export function findOwner(members: FamilyMember[], family: FamilyGroup): FamilyMember | undefined {
  return members.find((m) => m.linkedUserId === family.createdBy);
}

export function groupTitle(owner?: FamilyMember): string {
  return owner ? `${firstName(owner.name)}'s family group` : "Your family group";
}

export function accessSubtitle(role: AccessRole, isOwner: boolean): string {
  if (isOwner) return "Owner · Full access";
  return role === "caregiver" ? "Caregiver · Full access" : "Dependent · Own data only";
}

/**
 * Service functions throw plain Errors with user-ready messages for validation;
 * Firebase errors carry a `code` and get the generic fallback instead.
 */
export function getServiceErrorMessage(
  error: unknown,
  fallback = "Something went wrong. Please try again."
): string {
  if (error instanceof Error && !("code" in error)) return error.message;
  return fallback;
}
