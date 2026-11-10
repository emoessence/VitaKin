//familyService.ts
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { AccessRole, FamilyAccess } from "../types/FamilyAccess";
import { FamilyGroup } from "../types/FamilyGroup";
import { FamilyMember, Sex } from "../types/FamilyMember";
import { getUserFamilyAccess } from "./authService";
import { db, functions } from "./firebaseConfig";
import { COLLECTIONS, stripUndefined } from "./serviceUtils";

export interface FamilyContext {
  family: FamilyGroup;
  access: FamilyAccess;
  /** null if setup was interrupted; call ensureOwnMemberProfile to finish it. */
  ownMember: FamilyMember | null;
}

export interface MemberDetails {
  name: string;
  dateOfBirth: Date;
  sex?: Sex;
  relationship?: string;
}

export interface AddFamilyMemberInput {
  familyId: string;
  name: string;
  dateOfBirth: Date;
  sex?: Sex;
  relationship: string;
  photoUrl?: string;
}

export interface UpdateFamilyMemberInput {
  name?: string;
  dateOfBirth?: Date;
  sex?: Sex;
  relationship?: string;
  photoUrl?: string;
}

/** FamilyAccess document IDs MUST use this format (the security rules depend on it). */
export function familyAccessId(familyId: string, userId: string): string {
  return `${familyId}_${userId}`;
}

function validateMemberDetails(name: string, dateOfBirth: Date): void {
  if (!name.trim()) throw new Error("Please enter a name.");
  if (dateOfBirth.getTime() > Date.now()) {
    throw new Error("Date of birth cannot be in the future.");
  }
}

// ----------------------------------------------------------------------
// Family group and current user's context
// ----------------------------------------------------------------------

export async function getFamily(familyId: string): Promise<FamilyGroup | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.familyGroups, familyId));
  return snap.exists() ? (snap.data() as FamilyGroup) : null;
}

/** The signed-in user's own FamilyMember profile (works for caregivers and dependents). */
export async function getOwnMemberProfile(
  familyId: string,
  userId: string
): Promise<FamilyMember | null> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.familyMembers),
      where("familyId", "==", familyId),
      where("linkedUserId", "==", userId),
      limit(1)
    )
  );
  return snap.empty ? null : (snap.docs[0].data() as FamilyMember);
}

/** Everything the app needs after login. Returns null if the user has no family yet. */
export async function getFamilyContext(
  userId: string
): Promise<FamilyContext | null> {
  const access = await getUserFamilyAccess(userId);
  if (!access) return null;
  const family = await getFamily(access.familyId);
  if (!family) return null;
  const ownMember = await getOwnMemberProfile(access.familyId, userId);
  return { family, access, ownMember };
}

/** Creates the user's own FamilyMember profile if it doesn't exist yet. */
export async function ensureOwnMemberProfile(
  familyId: string,
  userId: string,
  details: MemberDetails
): Promise<FamilyMember> {
  const existing = await getOwnMemberProfile(familyId, userId);
  if (existing) return existing;
  validateMemberDetails(details.name, details.dateOfBirth);

  const ref = doc(collection(db, COLLECTIONS.familyMembers));
  const member: FamilyMember = stripUndefined({
    memberId: ref.id,
    familyId,
    name: details.name.trim(),
    dateOfBirth: Timestamp.fromDate(details.dateOfBirth),
    sex: details.sex,
    relationship: details.relationship?.trim() || "Self",
    linkedUserId: userId,
    linkStatus: "linked" as const,
  });
  await setDoc(ref, member);
  return member;
}

/**
 * Creates a family group with the user as creator and first caregiver.
 *
 * Three SEPARATE writes, in this order, because the security rules check the
 * state before each write (a single batch would be denied):
 *   1. familyGroups  2. familyAccess  3. familyMembers (own profile)
 * If step 2 fails the group is rolled back. If step 3 fails, getFamilyContext
 * returns ownMember = null and the app should call ensureOwnMemberProfile.
 */
export async function createFamily(
  userId: string,
  details: MemberDetails
): Promise<FamilyContext> {
  if (await getUserFamilyAccess(userId)) {
    throw new Error("You already belong to a family group.");
  }
  validateMemberDetails(details.name, details.dateOfBirth);

  const groupRef = doc(collection(db, COLLECTIONS.familyGroups));
  const familyId = groupRef.id;
  const family: FamilyGroup = {
    familyId,
    createdBy: userId,
    createdAt: Timestamp.now(),
  };
  await setDoc(groupRef, family);

  const accessId = familyAccessId(familyId, userId);
  const access: FamilyAccess = {
    accessId,
    familyId,
    userId,
    accessRole: "caregiver",
    grantedAt: Timestamp.now(),
  };
  try {
    await setDoc(doc(db, COLLECTIONS.familyAccess, accessId), access);
  } catch (error) {
    await deleteDoc(groupRef).catch(() => undefined);
    throw error;
  }

  const ownMember = await ensureOwnMemberProfile(
    familyId,
    userId,
    details
  );
  return { family, access, ownMember };
}

export function isFamilyCreator(family: FamilyGroup, userId: string): boolean {
  return family.createdBy === userId;
}

// ----------------------------------------------------------------------
// Family member profiles
// ----------------------------------------------------------------------

/** Caregiver-only. Dependents should use getOwnMemberProfile (rules deny the family list). */
export async function getFamilyMembers(
  familyId: string
): Promise<FamilyMember[]> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.familyMembers),
      where("familyId", "==", familyId)
    )
  );
  return snap.docs
    .map((d) => d.data() as FamilyMember)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function getFamilyMember(
  memberId: string
): Promise<FamilyMember | null> {
  const snap = await getDoc(doc(db, COLLECTIONS.familyMembers, memberId));
  return snap.exists() ? (snap.data() as FamilyMember) : null;
}

/** FR2: add a family member profile. Caregiver-only; no login is created. */
export async function addFamilyMember(
  input: AddFamilyMemberInput
): Promise<FamilyMember> {
  validateMemberDetails(input.name, input.dateOfBirth);
  if (!input.relationship.trim()) throw new Error("Please enter the relationship.");

  const ref = doc(collection(db, COLLECTIONS.familyMembers));
  const member: FamilyMember = stripUndefined({
    memberId: ref.id,
    familyId: input.familyId,
    name: input.name.trim(),
    dateOfBirth: Timestamp.fromDate(input.dateOfBirth),
    sex: input.sex,
    relationship: input.relationship.trim(),
    photoUrl: input.photoUrl,
    linkStatus: "none" as const,
  });
  await setDoc(ref, member);
  return member;
}

export async function updateFamilyMember(
  memberId: string,
  updates: UpdateFamilyMemberInput
): Promise<void> {
  if (updates.name !== undefined && !updates.name.trim()) {
    throw new Error("Please enter a name.");
  }
  if (updates.dateOfBirth && updates.dateOfBirth.getTime() > Date.now()) {
    throw new Error("Date of birth cannot be in the future.");
  }
  await updateDoc(
    doc(db, COLLECTIONS.familyMembers, memberId),
    stripUndefined({
      name: updates.name?.trim(),
      dateOfBirth: updates.dateOfBirth
        ? Timestamp.fromDate(updates.dateOfBirth)
        : undefined,
      sex: updates.sex,
      relationship: updates.relationship?.trim(),
      photoUrl: updates.photoUrl,
    })
  );
}

/**
 * Permanently removes a profile and all its records via a Cloud Function (the rules block client deletes).
 * Managed profiles: any caregiver. Linked profiles: the family owner only.
 */
export async function deleteFamilyMember(familyId: string, memberId: string): Promise<void> {
  await httpsCallable(functions, "deleteFamilyMember")({ familyId, memberId });
}

// ----------------------------------------------------------------------
// Family access (who can sign in to this family)
// ----------------------------------------------------------------------

/** Caregiver-only: everyone with access to the family. */
export async function getFamilyAccessList(
  familyId: string
): Promise<FamilyAccess[]> {
  const snap = await getDocs(
    query(
      collection(db, COLLECTIONS.familyAccess),
      where("familyId", "==", familyId)
    )
  );
  return snap.docs.map((d) => d.data() as FamilyAccess);
}

export async function setFamilyAccessRole(
  familyId: string,
  userId: string,
  accessRole: AccessRole
): Promise<void> {
  await updateDoc(
    doc(db, COLLECTIONS.familyAccess, familyAccessId(familyId, userId)),
    { accessRole }
  );
}