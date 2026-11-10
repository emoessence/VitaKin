// functions/src/common.ts
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp, type DocumentData } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";

if (getApps().length === 0) initializeApp();
export const db = getFirestore();

export const REGION = "asia-southeast1";
export const TIME_ZONE = "Asia/Kuala_Lumpur";

/** Keep in step with MISSED_GRACE_MS in src/utils/medication.ts. */
export const MISSED_GRACE_MS = 30 * 60 * 1000;

export const DAY_MS = 86_400_000;
/** Malaysia is UTC+8 with no daylight saving (same assumption as healthService.ts). */
export const MYT_OFFSET_MS = 8 * 60 * 60 * 1000;

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** The UTC instant at which the Malaysian calendar day containing `d` starts. */
export function mytDayStart(d: Date): Date {
  return new Date(Math.floor((d.getTime() + MYT_OFFSET_MS) / DAY_MS) * DAY_MS - MYT_OFFSET_MS);
}

export const formatTimeMYT = (d: Date) =>
  d.toLocaleTimeString("en-MY", { timeZone: TIME_ZONE, hour: "numeric", minute: "2-digit" });

/** "Thu, 14 Aug, 2:00 pm" */
export const formatWhenMYT = (d: Date) =>
  d.toLocaleString("en-MY", {
    timeZone: TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });

export interface MemberInfo {
  name: string;
  linkedUserId?: string;
}

/** Per-run cache so one family is only looked up once per scheduled run. */
export class FamilyLookup {
  private members = new Map<string, MemberInfo | null>();
  private caregiverIds = new Map<string, string[]>();
  private missedAlertPref = new Map<string, boolean>();

  async member(memberId: string): Promise<MemberInfo | null> {
    if (!this.members.has(memberId)) {
      const s = await db.doc(`familyMembers/${memberId}`).get();
      this.members.set(
        memberId,
        s.exists ? { name: s.get("name") ?? "Family member", linkedUserId: s.get("linkedUserId") } : null
      );
    }
    return this.members.get(memberId) ?? null;
  }

  async caregivers(familyId: string): Promise<string[]> {
    if (!this.caregiverIds.has(familyId)) {
      const snap = await db
        .collection("familyAccess")
        .where("familyId", "==", familyId)
        .where("accessRole", "==", "caregiver")
        .get();
      this.caregiverIds.set(familyId, snap.docs.map((d) => d.get("userId") as string));
    }
    return this.caregiverIds.get(familyId) ?? [];
  }

  /**
   * Who gets a reminder (FR7, FR11): the person's own account if they have one,
   * otherwise (managed profile) every caregiver in the family.
   */
  async reminderRecipients(familyId: string, memberId: string): Promise<string[]> {
    const m = await this.member(memberId);
    return m?.linkedUserId ? [m.linkedUserId] : this.caregivers(familyId);
  }

   /**
 * Who gets a missed-dose alert (FR8): the person's own account always, other caregivers
 * unless they turned "Missed doses of other family members" off.
 */
  async missedDoseRecipients(familyId: string, memberId: string): Promise<string[]> {
    const [member, caregivers] = await Promise.all([this.member(memberId), this.caregivers(familyId)]);
    const unknown = caregivers.filter((id) => !this.missedAlertPref.has(id));
    if (unknown.length > 0) {
      const snaps = await db.getAll(...unknown.map((id) => db.doc(`users/${id}`)));
      snaps.forEach((s) => this.missedAlertPref.set(s.id, s.get("familyMissedDoseAlerts") !== false));
    }
    // The person's own account always gets the alert, even when it is a dependent (not in `caregivers`).
    const ownId = member?.linkedUserId;
    const others = caregivers.filter((id) => id !== ownId && this.missedAlertPref.get(id) !== false);
    return ownId ? [ownId, ...others] : others;
  }
}

/** Dose instants (UTC ms) for one Malaysian day, honouring end date, weekdays, start date and createdAt. */
export function doseTimesOnDay(med: DocumentData, dayStart: Date): number[] {
  const end = med.endDate as Timestamp | undefined;
  if (end && end.toMillis() < dayStart.getTime()) return [];

  const days: number[] | undefined = med.schedule?.daysOfWeek;
  const weekday = new Date(dayStart.getTime() + MYT_OFFSET_MS).getUTCDay();
  if (days && days.length > 0 && !days.includes(weekday)) return [];

  const earliest = Math.max(
    (med.startDate as Timestamp).toMillis(),
    (med.createdAt as Timestamp | undefined)?.toMillis() ?? 0
  );
  return ((med.schedule?.times ?? []) as string[])
    .map((t) => {
      const [h, m] = t.split(":").map(Number);
      return dayStart.getTime() + (h * 60 + m) * 60_000;
    })
    .filter((at) => at >= earliest);
}

/** One list for every Gemini call. Newest first; each is tried in order. */
//export const GEMINI_MODELS = ["gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.6-flash"];
export const GEMINI_MODELS = ["gemini-3.6-flash", "gemini-3.7-flash", "gemini-3.8-flash"];

export async function generateWithFallback(
  ai: GoogleGenAI,
  contents: string,
  opts: { maxOutputTokens?: number; timeoutMs?: number } = {}
) {
  let lastError: unknown;
  for (const model of GEMINI_MODELS) {
    try {
      const res = await ai.models.generateContent({
        model,
        contents,
        config: {
          responseMimeType: "application/json",
          temperature: 0.2,
          maxOutputTokens: opts.maxOutputTokens ?? 1000,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          //httpOptions: { timeout: opts.timeoutMs ?? 20_000 },
          httpOptions: { timeout: Math.max(10_000, opts.timeoutMs ?? 12_000) },
        },
      });
      logger.info(`[Gemini] answered with ${model}`);
      return res;
    } catch (e) {
      logger.warn(`[Gemini] ${model} failed`, (e as Error)?.message);
      lastError = e;
    }
  }
  throw lastError;
}