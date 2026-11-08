//src/services/suggestionService.ts
import { httpsCallable } from "firebase/functions";
import type { AppointmentType } from "../types/Appointment";
import { functions } from "./firebaseConfig"; // export: getFunctions(app, "asia-southeast1")

/** Matches the Suggestion shape used by index.tsx / appointment.tsx, plus guidelineId and source. */
export interface Suggestion {
  key: string;
  guidelineId: string;
  /** Which dose of a vaccine series (1, 2, 3 ...); 0 for recurring check-ups. */
  doseNumber: number;
  memberId: string;
  /** "Overdue" | "Due now" | "This month" */
  when: string;
  /** Used as `title` in appointment.tsx and `text` in index.tsx. */
  title: string;
  type: AppointmentType;
  source: string;
  reason?: string;
}

export interface SuggestionExplanation {
  found: boolean;
  purpose?: string;
  whatToExpect?: string[];
  infoSource?: string;
  infoUrl?: string;
  facts: string[];
  source: string;
  sourceUrl: string;
  disabled?: boolean;
}

/** FR10. Pass memberIds to limit; dependents only ever get their own. Returns [] if the kill-switch is on. */
export async function fetchSuggestions(familyId: string, memberIds?: string[]): Promise<Suggestion[]> {
  const fn = httpsCallable<
    { familyId: string; memberIds?: string[] },
    { suggestions: Suggestion[]; disabled?: boolean }
  >(functions, "getSuggestions");
  return (await fn({ familyId, memberIds })).data.suggestions;
}

/**
 * Saved server-side, so the suggestion stays hidden after a reload.
 * reason "already_done" (vaccine series only): this dose and every earlier one were given before
 * the app was used, so the series moves on to the next dose.
 */
export async function dismissSuggestion(
  familyId: string,
  memberId: string,
  guidelineId: string,
  doseNumber = 0,
  reason: "dismissed" | "already_done" = "dismissed"
): Promise<void> {
  const fn = httpsCallable<
    { familyId: string; memberId: string; guidelineId: string; doseNumber: number; reason: string },
    { ok: boolean }
  >(functions, "dismissSuggestion");
  await fn({ familyId, memberId, guidelineId, doseNumber, reason });
}

export async function fetchSuggestionExplanation(
  familyId: string,
  guidelineId: string,
  doseNumber = 0
): Promise<SuggestionExplanation> {
  const fn = httpsCallable<
    { familyId: string; guidelineId: string; doseNumber: number },
    SuggestionExplanation
  >(functions, "explainSuggestion");
  return (await fn({ familyId, guidelineId, doseNumber })).data;
}