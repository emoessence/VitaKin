// functions/src/suggestions.ts
import { GoogleGenAI } from "@google/genai";
import { Timestamp } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { DAY_MS, db, generateWithFallback, REGION } from "./common";
import guidelineFile from "./guidelines.json";

const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");

// Dev only: set INCLUDE_UNVERIFIED=true in functions/.env.local to test with draft data.
const INCLUDE_UNVERIFIED = process.env.INCLUDE_UNVERIFIED === "true";
const MAX_PER_MEMBER = 3;
const DEFAULT_LEAD_DAYS = 30; // a dose appears this long before it is due
const OVERDUE_AFTER_DAYS = 30;
const READING_LOOKBACK_DAYS = 90; // how far back readings are loaded for personalised rules

// Priority levels (lower = shown first).
const RANK_OVERDUE = 0;
const RANK_DUE_NOW = 1;
const RANK_THIS_MONTH = 2;

// ---------- guideline schema ----------

/** Written the way schedules are: { months: 0 } = at birth, { months: 2 }, { years: 7 }. */
interface Age {
  months?: number;
  years?: number;
}
const toMonths = (a: Age) => (a.years ?? 0) * 12 + (a.months ?? 0);

type Condition =
  | "diabetes"
  | "heartDisease"
  | "hypertension"
  | "cancer"
  | "asthmaRespiratory"
  | "allergies"
  | "other";
type ReadingType = "bloodPressure" | "heartRate" | "bloodGlucose";

/** "At least N flagged readings of this type within the last D days." */
interface ReadingTrigger {
  type: ReadingType;
  minAttention: number;
  withinDays: number;
}

interface BaseGuideline {
  id: string;
  title: string;
  type: "appointment" | "vaccination";
  /** Only suggest to members of this sex. Members with no sex or "unspecified" are never shown it. */
  appliesTo?: "female" | "male";
  /**
   * Personalised rule (recurring only): suggested only when ANY listed condition is in the member's
   * family health history, OR the readings trigger is met.
   */
  requiresFamilyHistory?: Condition[];
  requiresReadings?: ReadingTrigger;
  /** Guideline ids this rule replaces when it applies, so the person does not get both. */
  supersedes?: string[];
  /**
   * Search term for the MedlinePlus health topic that explains this check-up or vaccine
   * (e.g. "mammography", "MMR vaccine"). No term = no AI explanation.
   */
  lookupTerm?: string;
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
  /** Why this was suggested to this person (personalised rules only). Fixed wording, not AI output. */
  reason?: string;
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

interface MemberRow { id: string; dob: Date; linkedUserId?: string; sex?: string }
interface ApptRow {
  memberId: string;
  status: string;
  title: string;
  guidelineId?: string;
  doseNumber?: number;
  at: Date;
}
interface Result { when: string; rank: number; title: string; doseNumber: number; reason?: string }

// ---------- personalisation data ----------

interface Personal {
  /** memberId -> conditions recorded in family health history */
  history: Map<string, Set<string>>;
  /** `${memberId}_${type}` -> times (ms) of readings flagged as outside the usual range */
  flagged: Map<string, number[]>;
}

const CONDITION_TEXT: Record<string, string> = {
  diabetes: "diabetes",
  heartDisease: "heart disease",
  hypertension: "high blood pressure",
  cancer: "cancer",
  asthmaRespiratory: "asthma or respiratory conditions",
  allergies: "allergies",
};

const READING_TEXT: Record<ReadingType, string> = {
  bloodPressure: "blood pressure",
  heartRate: "heart rate",
  bloodGlucose: "blood glucose",
};

/** Keep in step with classifyReading() in src/utils/health.ts (anything but "normal"). */
function needsAttention(r: FirebaseFirestore.DocumentData): boolean {
  switch (r.type) {
    case "bloodPressure":
      return r.systolic >= 130 || r.diastolic >= 80 || r.systolic < 90 || r.diastolic < 60;
    case "heartRate":
      return r.value > 100 || r.value < 60;
    case "bloodGlucose": {
      const mmol = r.unit === "mmol/L" ? r.value : r.value / 18.016;
      return mmol > 7.8 || mmol < 3.9;
    }
    default:
      return false;
  }
}

/**
 * Returns the reason a personalised rule applies to this member, or null if it does not.
 * The rule decides; the wording is fixed (no AI), so it can never state something the data does not show.
 */
function personalReason(g: RecurringGuideline, m: MemberRow, p: Personal, now: Date): string | null {
  const have = (g.requiresFamilyHistory ?? []).filter((c) => p.history.get(m.id)?.has(c));
  if (have.length > 0) {
    return `Family history includes ${have.map((c) => CONDITION_TEXT[c] ?? c).join(" and ")}.`;
  }
  const t = g.requiresReadings;
  if (t) {
    const since = now.getTime() - t.withinDays * DAY_MS;
    const n = (p.flagged.get(`${m.id}_${t.type}`) ?? []).filter((x) => x >= since).length;
    if (n >= t.minAttention) {
      return `${n} recent ${READING_TEXT[t.type]} readings were outside the usual range.`;
    }
  }
  return null;
}

// ---------- recurring check-ups ----------

function evaluateRecurring(
  g: RecurringGuideline,
  m: MemberRow,
  appts: ApptRow[],
  now: Date,
  p: Personal
): Result | null {
  // Personalised rules only apply when their trigger is met.
  let reason: string | undefined;
  if (g.requiresFamilyHistory || g.requiresReadings) {
    reason = personalReason(g, m, p, now) ?? undefined;
    if (!reason) return null;
  }

  // A check-up booked under the general rule this one replaces still counts.
  const ids = new Set([g.id, ...(g.supersedes ?? [])]);
  // guidelineId is reliable; the title fallback only catches manually typed matches.
  const mine = appts.filter(
    (a) =>
      a.memberId === m.id &&
      a.status !== "cancelled" &&
      ((a.guidelineId && ids.has(a.guidelineId)) || norm(a.title) === norm(g.title))
  );
  if (mine.some((a) => a.status === "upcoming")) return null;

  const age = ageInMonths(m.dob, now);
  if (age < toMonths(g.minAge) || age > toMonths(g.maxAge)) return null;

  const last = mine.filter((a) => a.status === "completed").sort((x, y) => y.at.getTime() - x.at.getTime())[0];
  const nextDue = last ? addMonths(last.at, g.repeatEveryMonths) : now;
  if (nextDue <= now) return { when: "Due now", rank: RANK_DUE_NOW, title: g.title, doseNumber: 0, reason };
  if (nextDue.getTime() - now.getTime() <= 30 * DAY_MS) {
    return { when: "This month", rank: RANK_THIS_MONTH, title: g.title, doseNumber: 0, reason };
  }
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

  if (now.getTime() > dueAt.getTime() + OVERDUE_AFTER_DAYS * DAY_MS) {
    return { when: "Overdue", rank: RANK_OVERDUE, title, doseNumber: next.dose };
  }
  if (now >= dueAt) return { when: "Due now", rank: RANK_DUE_NOW, title, doseNumber: next.dose };
  return { when: "This month", rank: RANK_THIS_MONTH, title, doseNumber: next.dose };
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

/**
 * Optional: reword titles in one call. Sends titles only, never names, dates, IDs,
 * family history, readings or the reason text.
 */
async function friendlyTitles(titles: string[]): Promise<string[]> {
  try {
    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY.value() });
    const out = await generateWithFallback(
      ai,
      `Rewrite each health reminder title as a short, friendly phrase (max 10 words) for a layperson. ` +
        `Keep the meaning identical and keep any dose number or the word "booster" exactly. ` +
        `Do not add medical claims, advice or dosing. ` +
        `Return ONLY a JSON array of ${titles.length} strings in the same order.\n` +
        JSON.stringify(titles),
      { maxOutputTokens: 2000, timeoutMs: 8_000 }
    );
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
  { secrets: [GEMINI_API_KEY], region: REGION },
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
      sex: d.get("sex"),
      linkedUserId: d.get("linkedUserId"),
    }));
    if (role === "dependent") members = members.filter((m) => m.linkedUserId === uid);
    if (requested) members = members.filter((m) => requested.includes(m.id));
    if (members.length === 0) return { suggestions: [] };

    console.log("suggestions", { uid, role, requested, memberCount: members.length });

    const now = new Date();
    // Personalisation data is optional: if it cannot be read (for example a missing index), the
    // general suggestions must still work, so these two reads fail soft.
    const soft = <T,>(label: string, p: Promise<T>) =>
      p.catch((e) => {
        console.error(`[Suggestions] ${label} unavailable, skipping personalisation`, e);
        return null;
      });
    const [apptSnap, dismissSnap, historySnap, readingSnap] = await Promise.all([
      db.collection("appointments").where("familyId", "==", familyId).get(),
      db.collection("dismissedSuggestions").where("familyId", "==", familyId).get(),
      soft("family history", db.collection("familyHealthHistory").where("familyId", "==", familyId).get()),
      // Needs a composite index: healthRecords (familyId ASC, recordedAt ASC).
      soft(
        "health readings",
        db
          .collection("healthRecords")
          .where("familyId", "==", familyId)
          .where("recordedAt", ">=", Timestamp.fromMillis(now.getTime() - READING_LOOKBACK_DAYS * DAY_MS))
          .get()
      ),
    ]);

    const appts: ApptRow[] = apptSnap.docs.map((d) => ({
      memberId: d.get("memberId"),
      status: d.get("status"),
      title: d.get("title") ?? "",
      guidelineId: d.get("guidelineId"),
      doseNumber: d.get("doseNumber"),
      at: (d.get("scheduledAt") as Timestamp).toDate(),
    }));

    // Data the personalised rules read.
    const personal: Personal = { history: new Map(), flagged: new Map() };
    for (const d of historySnap?.docs ?? []) {
      const k = d.get("memberId") as string;
      const set = personal.history.get(k) ?? new Set<string>();
      set.add(d.get("condition"));
      personal.history.set(k, set);
    }
    for (const d of readingSnap?.docs ?? []) {
      if (!needsAttention(d.data())) continue;
      const k = `${d.get("memberId")}_${d.get("type")}`;
      personal.flagged.set(k, [
        ...(personal.flagged.get(k) ?? []),
        (d.get("recordedAt") as Timestamp).toMillis(),
      ]);
    }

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

    const picked: (SuggestionDto & { rank: number })[] = [];
    for (const m of members) {
      const forMember: (SuggestionDto & { rank: number })[] = [];
      // General rules replaced by a personalised rule that applies to this member. Collected even
      // when the personalised suggestion was dismissed, so the general one does not pop back up.
      const replaced = new Set<string>();

      for (const g of GUIDELINES) {
        if (g.appliesTo && m.sex !== g.appliesTo) continue;
        const r =
          g.kind === "series"
            ? evaluateSeries(g, m, appts, givenUpTo.get(`${m.id}_${g.id}`) ?? 0, now)
            : evaluateRecurring(g, m, appts, now, personal);
        if (!r) continue;
        g.supersedes?.forEach((id) => replaced.add(id));
        if (dismissed.has(`${m.id}_${g.id}_${r.doseNumber}`)) continue;
        forMember.push({
          key: `${m.id}_${g.id}_${r.doseNumber}`,
          guidelineId: g.id,
          doseNumber: r.doseNumber,
          memberId: m.id,
          when: r.when,
          title: r.title,
          type: g.type,
          source: g.source,
          reason: r.reason,
          rank: r.rank,
        });
      }

      // Most urgent first; within a level, personalised suggestions come first.
      const kept = forMember.filter((f) => !replaced.has(f.guidelineId));
      kept.sort((a, b) => a.rank - b.rank || Number(!!b.reason) - Number(!!a.reason));
      picked.push(...kept.slice(0, MAX_PER_MEMBER));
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
export const dismissSuggestion = onCall({ region: REGION }, async (req) => {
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

// ---------- explanation for the suggestion detail screen ----------

/** 12 -> "year", 24 -> "2 years", 6 -> "6 months". */
const describeInterval = (months: number) =>
  months % 12 === 0 ? (months === 12 ? "year" : `${months / 12} years`) : months === 1 ? "month" : `${months} months`;

/** { months: 0 } -> "birth", { months: 9 } -> "9 months", { years: 7 } -> "7 years". */
function describeAge(a: Age): string {
  const m = toMonths(a);
  if (m === 0) return "birth";
  if (m < 24) return `${m} months`;
  return `${Number((m / 12).toFixed(1))} years`;
}

/** Facts straight from the (MOH) guideline. No AI, no external lookup. */
function guidelineFacts(g: Guideline, doseNumber: number): string[] {
  if (g.kind === "recurring") {
    const max = toMonths(g.maxAge) >= 1200 ? "and above" : `to ${describeAge(g.maxAge)}`;
    return [`Recommended every ${describeInterval(g.repeatEveryMonths)}.`, `Suggested for ages ${describeAge(g.minAge)} ${max}.`];
  }
  const doses = [...g.doses].sort((a, b) => a.dose - b.dose);
  const d = doses.find((x) => x.dose === doseNumber);
  if (!d) return [];
  const facts = [`Dose ${d.dose} of ${doses.length}${d.label ? ` (${d.label})` : ""}.`, `Recommended at ${describeAge(d.dueAge)}.`];
  if (d.minIntervalDays) facts.push(`At least ${d.minIntervalDays} days after the previous dose.`);
  return facts;
}

// ---------- MedlinePlus lookup (same idea as openFDA for medications) ----------

const MEDLINEPLUS_URL = "https://wsearch.nlm.nih.gov/ws/query";
const EXPLANATION_TTL_MS = 90 * DAY_MS;

const decodeEntities = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");

/** The service returns HTML escaped inside XML: decode, strip tags, decode what is left. */
const plainText = (raw: string) => decodeEntities(decodeEntities(raw).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

/** One search. `encodedQuery` is already URL-encoded ("+" = AND, "+OR+" = OR). */
async function queryHealthTopic(encodedQuery: string): Promise<{ title: string; url: string; text: string } | null> {
  const url = `${MEDLINEPLUS_URL}?db=healthTopics&term=${encodedQuery}&retmax=1&tool=vitakin`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`MedlinePlus returned HTTP ${res.status}`);
  const xml = await res.text();

  const doc = xml.match(/<document\b[^>]*\burl="([^"]+)"[\s\S]*?<\/document>/);
  if (!doc) {
    console.log("[Suggestion AI] MedlinePlus: no document for", encodedQuery, xml.slice(0, 300));
    return null;
  }
  const field = (name: string) => doc[0].match(new RegExp(`<content name="${name}">([\\s\\S]*?)</content>`))?.[1];
  const full = field("FullSummary");
  if (!full) {
    console.log("[Suggestion AI] MedlinePlus: no FullSummary for", encodedQuery, doc[0].slice(0, 300));
    return null;
  }
  return { title: plainText(field("title") ?? encodedQuery), url: doc[1], text: plainText(full).slice(0, 3000) };
}

/**
 * Words in a search are ANDed, so "BCG vaccine" only matches a topic containing both words and often finds
 * nothing. Try the exact words first, then fall back to ANY of the words (results are ranked by relevance).
 */
async function fetchHealthTopic(term: string): Promise<{ title: string; url: string; text: string } | null> {
  const words = term.trim().split(/\s+/).filter(Boolean).map(encodeURIComponent);
  if (words.length === 0) return null;
  const attempts = [words.join("+"), ...(words.length > 1 ? [words.join("+OR+")] : [])];
  for (const q of attempts) {
    const topic = await queryHealthTopic(q);
    console.log("[Suggestion AI] MedlinePlus", { term, query: q, matched: topic?.title ?? null });
    if (topic) return topic;
  }
  return null;
}

/**
 * Explanation of a guideline: MedlinePlus text summarised by Gemini, plus schedule facts from the guideline.
 * It depends only on the guideline, never on the person, so no health data reaches the AI and the
 * result is cached once for everyone in guidelineExplanations/.
 */
export const explainSuggestion = onCall(
  { secrets: [GEMINI_API_KEY], region: REGION, timeoutSeconds: 60 },
  async (req) => {
    if (!req.auth) throw new HttpsError("unauthenticated", "Sign in first.");
    const familyId = String(req.data?.familyId ?? "");
    const guidelineId = String(req.data?.guidelineId ?? "");
    const doseNumber = Number(req.data?.doseNumber ?? 0);
    if (!familyId || !guidelineId) throw new HttpsError("invalid-argument", "Missing fields.");

    await requireAccess(req.auth.uid, familyId);
    if (await killSwitchOn()) return { found: false, disabled: true, facts: [], source: "", sourceUrl: "" };

    const g = GUIDELINES.find((x) => x.id === guidelineId);
    if (!g) throw new HttpsError("invalid-argument", "Unknown guideline.");
    if (g.kind === "series" && !g.doses.some((d) => d.dose === doseNumber)) {
      throw new HttpsError("invalid-argument", "Unknown dose.");
    }

    const base = { facts: guidelineFacts(g, doseNumber), source: g.source, sourceUrl: g.sourceUrl };
    if (!g.lookupTerm) {
      console.log("[Suggestion AI] guideline has no lookupTerm:", g.id);
      return { found: false, ...base };
    }

    // 1. Cached?
    const cacheRef = db.doc(`guidelineExplanations/${g.id}_${doseNumber}`);
    const cached = await cacheRef.get();
    if (
      cached.exists &&
      cached.get("lookupTerm") === g.lookupTerm &&
      Date.now() - (cached.get("generatedAt") as Timestamp).toMillis() < EXPLANATION_TTL_MS
    ) {
      const c = cached.data()!;
      return { found: true, purpose: c.purpose, whatToExpect: c.whatToExpect, infoSource: c.infoSource, infoUrl: c.infoUrl, ...base };
    }

    // 2. Look the topic up. Never let the model guess when nothing is found.
    let topic: Awaited<ReturnType<typeof fetchHealthTopic>>;
    try {
      topic = await fetchHealthTopic(g.lookupTerm);
    } catch (e) {
      console.error("[Suggestion AI] MedlinePlus failed", e);
      throw new HttpsError("unavailable", "The health information service is not responding.");
    }
    if (!topic) return { found: false, ...base };

    // 3. Summarise ONLY that text.
    const prompt =
      `Using ONLY the text below about "${topic.title}", write for a layperson (reading age ~12) about "${g.title}".\n` +
      `Return JSON: {"purpose": string (1-2 sentences: what it is and why it is recommended), ` +
      `"whatToExpect": string[] (max 4 short items: what the test or vaccination involves, or common mild reactions)}.\n` +
      `If the text does not support something, omit it. No diagnosis, no dosing, no advice about a specific person, ` +
      `and do not mention any country's schedule or recommended ages.\n\nTEXT:\n${topic.text}`;

    let out;
    try {
      out = await generateWithFallback(new GoogleGenAI({ apiKey: GEMINI_API_KEY.value() }), prompt);
    } catch {
      throw new HttpsError("unavailable", "The AI service is busy. Please try again in a minute.");
    }

    let parsed: { purpose?: unknown; whatToExpect?: unknown };
    try {
      parsed = JSON.parse(out.text ?? "{}");
    } catch {
      throw new HttpsError("internal", "The AI response could not be read.");
    }
    const purpose = typeof parsed.purpose === "string" ? parsed.purpose.trim() : "";
    if (!purpose || purpose.length > 600) throw new HttpsError("internal", "The AI response could not be read.");
    const whatToExpect = (Array.isArray(parsed.whatToExpect) ? parsed.whatToExpect : [])
      .filter((x): x is string => typeof x === "string" && x.trim().length > 0 && x.length <= 160)
      .map((x) => x.trim())
      .slice(0, 4);

    const infoSource = `MedlinePlus (U.S. National Library of Medicine): ${topic.title}`;
    await cacheRef.set({
      lookupTerm: g.lookupTerm,
      purpose,
      whatToExpect,
      infoSource,
      infoUrl: topic.url,
      generatedAt: Timestamp.now(),
    });
    return { found: true, purpose, whatToExpect, infoSource, infoUrl: topic.url, ...base };
  }
);
