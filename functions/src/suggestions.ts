// functions/src/suggestions.ts
// Hybrid suggestions (FR10): deterministic rules pick WHAT is recommended;
// Gemini (optional) only rewords the titles. Requires "resolveJsonModule": true in tsconfig.
import { GoogleGenAI } from "@google/genai";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import guidelineFile from "./guidelines.json";

if (getApps().length === 0) initializeApp();
const db = getFirestore();
const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

// Dev only: set INCLUDE_UNVERIFIED=true in functions/.env.local to test with draft data.
const INCLUDE_UNVERIFIED = process.env.INCLUDE_UNVERIFIED === "true";
const MAX_PER_MEMBER = 5;
const DEFAULT_LEAD_DAYS = 30; // a dose appears this long before it is due
const OVERDUE_AFTER_DAYS = 30;
const DAY_MS = 86_400_000;

// ---------- guideline schema ----------

/** Written the way schedules are: { months: 0 } = at birth, { months: 2 }, { years: 7 }. */
interface Age {
  months?: number;
  years?: number;
}
const toMonths = (a: Age) => (a.years ?? 0) * 12 + (a.months ?? 0);

interface BaseGuideline {
  id: string;
  title: string;
  type: "appointment" | "vaccination";
  source: string;
  sourceUrl: string;
  verified: boolean;
}

/** A check-up repeated every N months while the person is inside the age window. */
interface RecurringGuideline extends BaseGuideline {
  kind: "recurring";
  minAge: Age;
  maxAge: Age;
  repeatEveryMonths: number;
}

interface Dose {
  dose: number; // 1, 2, 3 ...
  dueAge: Age;
  minIntervalDays?: number; // earliest this dose may follow the previous one
  label?: string; // e.g. "booster dose" (default: "dose 2 of 4")
  leadDays?: number;
}

/** One vaccine with several doses. Only the NEXT dose is suggested. */
interface SeriesGuideline extends BaseGuideline {
  kind: "series";
  doses: Dose[];
  catchUpUntilAge?: Age; // stop suggesting after this age (default: last dose age + 2 years)
}

type Guideline = RecurringGuideline | SeriesGuideline;

const GUIDELINES: Guideline[] = (guidelineFile.guidelines as unknown as Guideline[]).filter(
  (g) => g.verified || INCLUDE_UNVERIFIED
);

export interface SuggestionDto {
  key: string; // `${memberId}_${guidelineId}_${doseNumber}`
  guidelineId: string;
  doseNumber: number; // 0 for recurring items
  memberId: string;
  when: string; // "Overdue" | "Due now" | "This month"
  title: string;
  type: "appointment" | "vaccination";
  source: string;
}

// ---------- helpers ----------

const addMonths = (d: Date, n: number) => {
  const r = new Date(d);
  r.setMonth(r.getMonth() + n);
  return r;
};

function ageInMonths(dob: Date, now: Date): number {
  let m = (now.getFullYear() - dob.getFullYear()) * 12 + (now.getMonth() - dob.getMonth());
  if (now.getDate() < dob.getDate()) m -= 1;
  return Math.max(m, 0);
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

interface MemberRow { id: string; dob: Date; linkedUserId?: string }
interface ApptRow {
  memberId: string;
  status: string;
  title: string;
  guidelineId?: string;
  doseNumber?: number;
  at: Date;
}
interface Result { when: string; rank: number; title: string; doseNumber: number }

// ---------- recurring check-ups ----------

function evaluateRecurring(g: RecurringGuideline, m: MemberRow, appts: ApptRow[], now: Date): Result | null {
  // guidelineId is reliable; the title fallback only catches manually typed matches.
  const mine = appts.filter(
    (a) => a.memberId === m.id && a.status !== "cancelled" && (a.guidelineId === g.id || norm(a.title) === norm(g.title))
  );
  if (mine.some((a) => a.status === "upcoming")) return null;

  const age = ageInMonths(m.dob, now);
  if (age < toMonths(g.minAge) || age > toMonths(g.maxAge)) return null;

  const last = mine.filter((a) => a.status === "completed").sort((x, y) => y.at.getTime() - x.at.getTime())[0];
  const nextDue = last ? addMonths(last.at, g.repeatEveryMonths) : now;
  if (nextDue <= now) return { when: "Due now", rank: 0, title: g.title, doseNumber: 0 };
  if (nextDue.getTime() - now.getTime() <= 30 * DAY_MS) return { when: "This month", rank: 1, title: g.title, doseNumber: 0 };
  return null;
}

// ---------- multi-dose vaccine series ----------

/**
 * Progress model: doses are given in order, so progress is "the highest dose done".
 *  - a completed appointment for the series counts as its doseNumber (or the next dose if unnumbered)
 *  - "already given" on dose N (from the app) counts doses 1..N as done, because the person has
 *    no record in the app
 * The next dose is the first one above that level.
 */
function evaluateSeries(
  g: SeriesGuideline,
  m: MemberRow,
  appts: ApptRow[],
  givenUpTo: number,
  now: Date
): Result | null {
  const mine = appts.filter((a) => a.memberId === m.id && a.status !== "cancelled" && a.guidelineId === g.id);

  // One booked dose at a time: wait until it is completed or cancelled.
  if (mine.some((a) => a.status === "upcoming")) return null;

  const completed = mine.filter((a) => a.status === "completed").sort((x, y) => x.at.getTime() - y.at.getTime());
  let level = givenUpTo;
  for (const a of completed) level = Math.max(level, a.doseNumber ?? level + 1);
  const lastDoneAt = completed.length > 0 ? completed[completed.length - 1].at : undefined;

  const doses = [...g.doses].sort((a, b) => a.dose - b.dose);
  const next = doses.find((d) => d.dose > level);
  if (!next) return null; // series complete

  // Due on the recommended age, but never sooner than the minimum interval after the last dose.
  let dueAt = addMonths(m.dob, toMonths(next.dueAge));
  if (next.minIntervalDays && lastDoneAt) {
    dueAt = new Date(Math.max(dueAt.getTime(), lastDoneAt.getTime() + next.minIntervalDays * DAY_MS));
  }

  const lastDoseAge = toMonths(doses[doses.length - 1].dueAge);
  const catchUpEnd = addMonths(m.dob, g.catchUpUntilAge ? toMonths(g.catchUpUntilAge) : lastDoseAge + 24);
  const leadMs = (next.leadDays ?? DEFAULT_LEAD_DAYS) * DAY_MS;
  if (now.getTime() < dueAt.getTime() - leadMs || now > catchUpEnd) return null;

  const title =
    doses.length > 1 ? `${g.title} (${next.label ?? `dose ${next.dose} of ${doses.length}`})` : g.title;

  if (now.getTime() > dueAt.getTime() + OVERDUE_AFTER_DAYS * DAY_MS) return { when: "Overdue", rank: 0, title, doseNumber: next.dose };
  if (now >= dueAt) return { when: "Due now", rank: 0, title, doseNumber: next.dose };
  return { when: "This month", rank: 1, title, doseNumber: next.dose };
}

// ---------- access, switch, wording ----------

/** Caller must have a familyAccess doc. Returns their role. */
async function requireAccess(uid: string, familyId: string): Promise<"caregiver" | "dependent"> {
  const snap = await db.doc(`familyAccess/${familyId}_${uid}`).get(); // ID format matches the client + rules
  if (!snap.exists) throw new HttpsError("permission-denied", "No access to this family.");
  return snap.get("accessRole");
}

async function killSwitchOn(): Promise<boolean> {
  // Create config/ai { suggestionsEnabled: true } in Firestore. Missing doc = enabled.
  const snap = await db.doc("config/ai").get();
  return snap.exists && snap.get("suggestionsEnabled") === false;
}

/** Optional: reword titles in one call. Sends titles only, never names, dates or IDs. */
async function friendlyTitles(titles: string[]): Promise<string[]> {
  try {
    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY.value() });
    const out = await ai.models.generateContent({
      model: "gemini-2.5-flash", // check Google's docs for the current model name
      contents:
        `Rewrite each health reminder title as a short, friendly phrase (max 10 words) for a layperson. ` +
        `Keep the meaning identical and keep any dose number or the word "booster" exactly. ` +
        `Do not add medical claims, advice or dosing. ` +
        `Return ONLY a JSON array of ${titles.length} strings in the same order.\n` +
        JSON.stringify(titles),
      config: { responseMimeType: "application/json", temperature: 0.2 },
    });
    const parsed = JSON.parse(out.text ?? "[]");
    const ok =
      Array.isArray(parsed) &&
      parsed.length === titles.length &&
      parsed.every((t, i) => {
        if (typeof t !== "string" || t.trim().length === 0 || t.length > 90) return false;
        // Dose numbers must survive the rewrite, otherwise use the original title.
        const digits = titles[i].match(/\d+/g) ?? [];
        return digits.every((d) => t.includes(d));
      });
    return ok ? parsed.map((t: string) => t.trim()) : titles;
  } catch {
    return titles; // fall back to the guideline's own title
  }
}

// ---------- callables ----------

export const getSuggestions = onCall(
  { secrets: [GEMINI_API_KEY], region: "asia-southeast1" },
  async (req) => {
    if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
    const uid = req.auth.uid;
    const familyId = String(req.data?.familyId ?? "");
    const requested: string[] | undefined = Array.isArray(req.data?.memberIds) ? req.data.memberIds : undefined;
    if (!familyId) throw new HttpsError("invalid-argument", "familyId required.");

    const role = await requireAccess(uid, familyId);
    if (await killSwitchOn()) return { suggestions: [], disabled: true };

    // Members this caller may see.
    const memSnap = await db.collection("familyMembers").where("familyId", "==", familyId).get();
    let members: MemberRow[] = memSnap.docs.map((d) => ({
      id: d.id,
      dob: (d.get("dateOfBirth") as Timestamp).toDate(),
      linkedUserId: d.get("linkedUserId"),
    }));
    if (role === "dependent") members = members.filter((m) => m.linkedUserId === uid);
    if (requested) members = members.filter((m) => requested.includes(m.id));
    if (members.length === 0) return { suggestions: [] };

    const [apptSnap, dismissSnap] = await Promise.all([
      db.collection("appointments").where("familyId", "==", familyId).get(),
      db.collection("dismissedSuggestions").where("familyId", "==", familyId).get(),
    ]);
    const appts: ApptRow[] = apptSnap.docs.map((d) => ({
      memberId: d.get("memberId"),
      status: d.get("status"),
      title: d.get("title") ?? "",
      guidelineId: d.get("guidelineId"),
      doseNumber: d.get("doseNumber"),
      at: (d.get("scheduledAt") as Timestamp).toDate(),
    }));

    // Dismissals hide ONE dose; "already given" moves a series forward. Old docs without
    // doseNumber/reason are plain dismissals of a recurring item (dose 0).
    const dismissed = new Set<string>();
    const givenUpTo = new Map<string, number>(); // `${memberId}_${guidelineId}` -> highest dose given
    for (const d of dismissSnap.docs) {
      const dose: number = d.get("doseNumber") ?? 0;
      if (d.get("reason") === "already_done") {
        const k = `${d.get("memberId")}_${d.get("guidelineId")}`;
        givenUpTo.set(k, Math.max(givenUpTo.get(k) ?? 0, dose));
      } else {
        dismissed.add(`${d.get("memberId")}_${d.get("guidelineId")}_${dose}`);
      }
    }

    const now = new Date();
    const picked: (SuggestionDto & { rank: number })[] = [];
    for (const m of members) {
      const forMember: (SuggestionDto & { rank: number })[] = [];
      for (const g of GUIDELINES) {
        const r =
          g.kind === "series"
            ? evaluateSeries(g, m, appts, givenUpTo.get(`${m.id}_${g.id}`) ?? 0, now)
            : evaluateRecurring(g, m, appts, now);
        if (!r || dismissed.has(`${m.id}_${g.id}_${r.doseNumber}`)) continue;
        forMember.push({
          key: `${m.id}_${g.id}_${r.doseNumber}`,
          guidelineId: g.id,
          doseNumber: r.doseNumber,
          memberId: m.id,
          when: r.when,
          title: r.title,
          type: g.type,
          source: g.source,
          rank: r.rank,
        });
      }
      forMember.sort((a, b) => a.rank - b.rank);
      picked.push(...forMember.slice(0, MAX_PER_MEMBER));
    }

    // Optional wording pass; the guideline decides the content, the title keeps its meaning.
    const friendly = picked.length > 0 ? await friendlyTitles(picked.map((p) => p.title)) : [];
    const suggestions: SuggestionDto[] = picked.map(({ rank, ...s }, i) => ({ ...s, title: friendly[i] ?? s.title }));
    return { suggestions };
  }
);

/**
 * reason "dismissed": hide this one suggestion (that dose).
 * reason "already_done": series only. Records that this dose, and every earlier one, was given
 * before the app was used, so the series moves on to the next dose.
 */
export const dismissSuggestion = onCall({ region: "asia-southeast1" }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
  const { familyId, memberId, guidelineId } = req.data ?? {};
  const reason = req.data?.reason === "already_done" ? "already_done" : "dismissed";
  const doseNumber = Number(req.data?.doseNumber ?? 0);
  if (!familyId || !memberId || !guidelineId) throw new HttpsError("invalid-argument", "Missing fields.");

  const g = GUIDELINES.find((x) => x.id === guidelineId);
  if (!g) throw new HttpsError("invalid-argument", "Unknown guideline.");
  if (g.kind === "series") {
    if (!g.doses.some((d) => d.dose === doseNumber)) throw new HttpsError("invalid-argument", "Unknown dose.");
  } else if (doseNumber !== 0 || reason === "already_done") {
    throw new HttpsError("invalid-argument", "Only vaccine series support this.");
  }

  const role = await requireAccess(req.auth.uid, familyId);
  const member = await db.doc(`familyMembers/${memberId}`).get();
  if (!member.exists || member.get("familyId") !== familyId) throw new HttpsError("not-found", "Member not found.");
  if (role === "dependent" && member.get("linkedUserId") !== req.auth.uid) {
    throw new HttpsError("permission-denied", "Not your profile.");
  }

  await db.doc(`dismissedSuggestions/${familyId}_${memberId}_${guidelineId}_${doseNumber}`).set({
    familyId,
    memberId,
    guidelineId,
    doseNumber,
    reason,
    dismissedBy: req.auth.uid,
    dismissedAt: Timestamp.now(),
  });
  return { ok: true };
});
