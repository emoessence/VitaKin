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
import { AccessRole, FamilyAccess } from "../types/FamilyAccess";
import { FamilyGroup } from "../types/FamilyGroup";
import { AccountType, FamilyMember } from "../types/FamilyMember";
import { getUserFamilyAccess } from "./authService";
import { auth, db } from "./firebaseConfig";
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
  relationship?: string;
}

export interface AddFamilyMemberInput {
  familyId: string;
  name: string;
  dateOfBirth: Date;
  relationship: string;
  accountType?: AccountType; // defaults to "dependent"
  photoUrl?: string;
}

export interface UpdateFamilyMemberInput {
  name?: string;
  dateOfBirth?: Date;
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

export function getMemberAge(dateOfBirth: Timestamp, now = new Date()): number {
  const dob = dateOfBirth.toDate();
  let age = now.getFullYear() - dob.getFullYear();
  const hadBirthday =
    now.getMonth() > dob.getMonth() ||
    (now.getMonth() === dob.getMonth() && now.getDate() >= dob.getDate());
  if (!hadBirthday) age -= 1;
  return age;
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
  details: MemberDetails,
  accountType: AccountType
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
    relationship: details.relationship?.trim() || "Self",
    accountType,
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
    details,
    "caregiver"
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
    relationship: input.relationship.trim(),
    photoUrl: input.photoUrl,
    accountType: input.accountType ?? "dependent",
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
      relationship: updates.relationship?.trim(),
      photoUrl: updates.photoUrl,
    })
  );
}

/**
 * Deletes the profile document ONLY. The member's medications, appointments,
 * readings etc. are NOT removed (security rules block clients from deleting
 * dose history). A Cloud Function on member deletion must cascade-delete them;
 * do not ship this action without it.
 */
export async function deleteFamilyMember(memberId: string): Promise<void> {
  const ref = doc(db, COLLECTIONS.familyMembers, memberId);
  const snap = await getDoc(ref);
  if (!snap.exists()) return;
  const member = snap.data() as FamilyMember;
  if (member.linkedUserId && member.linkedUserId === auth.currentUser?.uid) {
    throw new Error("You cannot delete your own profile.");
  }
  await deleteDoc(ref);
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

/**
 * Creator-only: grants an existing user access. To invite by email, a Cloud
 * Function must look up the user's uid first (clients cannot search users).
 */
export async function grantFamilyAccess(
  familyId: string,
  userId: string,
  accessRole: AccessRole
): Promise<FamilyAccess> {
  const accessId = familyAccessId(familyId, userId);
  const access: FamilyAccess = {
    accessId,
    familyId,
    userId,
    accessRole,
    grantedAt: Timestamp.now(),
  };
  await setDoc(doc(db, COLLECTIONS.familyAccess, accessId), access);
  return access;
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

/** Creator-only. The creator cannot revoke their own access. */
export async function revokeFamilyAccess(
  familyId: string,
  userId: string
): Promise<void> {
  if (userId === auth.currentUser?.uid) {
    throw new Error("You cannot remove your own access.");
  }
  await deleteDoc(
    doc(db, COLLECTIONS.familyAccess, familyAccessId(familyId, userId))
  );
}