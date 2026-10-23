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
  /** Epoch milliseconds. */
  expiresAt: number;
}

export interface AcceptInviteResult {
  familyId: string;
  role: AccessRole;
}

const createInviteFn = httpsCallable<CreateInviteInput, InviteResult>(functions, "createInvite");
const acceptInviteFn = httpsCallable<{ code: string }, AcceptInviteResult>(functions, "acceptInvite");

/** Caregiver: make a single-use code (7 days). Dependent invites also mark the profile "pending". */
export async function createInvite(input: CreateInviteInput): Promise<InviteResult> {
  return (await createInviteFn(input)).data;
}

/** New user: redeem a code. Afterwards call refreshFamily() so the route guard re-evaluates. */
export async function acceptInvite(code: string): Promise<AcceptInviteResult> {
  return (await acceptInviteFn({ code })).data;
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
