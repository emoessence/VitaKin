//src/services/inviteService.ts
import { getApp } from "firebase/app";
import { getFunctions, httpsCallable } from "firebase/functions";
import type { AccessRole } from "../types/FamilyAccess";
import "./firebaseConfig"; // makes sure the Firebase app exists before getApp()

/** Must match REGION in functions/src/index.ts. */
const functions = getFunctions(getApp(), "asia-southeast1");

export interface CreateInviteInput {
  familyId: string;
  role: AccessRole;
  /** Required for role "dependent": the managed profile to link. */
  memberId?: string;
}

export interface InviteResult {
  code: string;
  /** Needed to cancel the code later. Not secret-bearing: it is a hash. */
  inviteId: string;
  role: AccessRole;
  /** Epoch milliseconds. */
  expiresAt: number;
}

export interface InvitePreview {
  role: AccessRole;
  familyName: string;
  /** Set when the code is tied to an existing profile. */
  memberName?: string;
  /** True when no profile is attached: the joiner brings their own. */
  newProfile: boolean;
  /** True when the signed-in user is alone in a family of their own, which will be merged or removed. */
  moving: boolean;
  expiresAt: number;
}

export interface AcceptInviteResult {
  familyId: string;
  role: AccessRole;
}

/** Only needed when the code has no profile and the user has none yet. dateOfBirth is epoch ms. */
export interface JoinProfile {
  name: string;
  dateOfBirth: number;
}

const createInviteFn = httpsCallable<CreateInviteInput, InviteResult>(functions, "createInvite");
const validateInviteFn = httpsCallable<{ code: string }, InvitePreview>(functions, "validateInvite");
//const acceptInviteFn = httpsCallable<{ code: string }, AcceptInviteResult>(functions, "acceptInvite");
const acceptInviteFn = httpsCallable<{ code: string; profile?: JoinProfile }, AcceptInviteResult>(
  functions,
  "acceptInvite"
);
const revokeInviteFn = httpsCallable<{ familyId: string; inviteId?: string; memberId?: string }, { revoked: number }>(
  functions,
  "revokeInvite"
);
const revokeAccessFn = httpsCallable<{ familyId: string; userId: string }, { ok: boolean }>(
  functions,
  "revokeMemberAccess"
);

/** Caregiver codes: family owner only. Dependent codes: full-access caregivers. Valid 24 hours. */
export async function createInvite(input: CreateInviteInput): Promise<InviteResult> {
  return (await createInviteFn(input)).data;
}

/** Look at a code without using it (confirmation screen). */
export async function validateInvite(code: string): Promise<InvitePreview> {
  return (await validateInviteFn({ code })).data;
}

/** Redeem a code. Afterwards call refreshFamily() so the route guard re-evaluates. */
/* export async function acceptInvite(code: string): Promise<AcceptInviteResult> {
  return (await acceptInviteFn({ code })).data;
} */

/** Redeem a code. Afterwards call refreshFamily() so the route guard re-evaluates. */
export async function acceptInvite(code: string, profile?: JoinProfile): Promise<AcceptInviteResult> {
  return (await acceptInviteFn({ code, profile })).data;
}

export async function revokeInvite(params: { familyId: string; inviteId?: string; memberId?: string }): Promise<void> {
  await revokeInviteFn(params);
}

/** Owner only: removes someone's access and unlinks their profile (records are kept). */
export async function revokeMemberAccess(familyId: string, userId: string): Promise<void> {
  await revokeAccessFn({ familyId, userId });
}

export function normaliseInviteCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** "ABCD1234" -> "ABCD-1234" */
export function formatInviteCode(code: string): string {
  const c = normaliseInviteCode(code);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}

export function getInviteErrorMessage(error: unknown): string {
  const code = (error as { code?: string })?.code ?? "";
  const message = (error as { message?: string })?.message ?? "";
  switch (code) {
    case "functions/not-found":
      return "That code is not valid or has expired. Ask for a new one.";
    case "functions/resource-exhausted":
      return "Too many attempts. Please wait a while and try again.";
    case "functions/permission-denied":
    case "functions/failed-precondition":
    case "functions/invalid-argument":
      return message || "We could not do that. Please try again.";
    case "functions/unavailable":
      return "Cannot connect. Please check your internet connection.";
    default:
      return "Something went wrong. Please try again.";
  }
}
