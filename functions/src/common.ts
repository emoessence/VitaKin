// functions/src/common.ts
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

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
}
