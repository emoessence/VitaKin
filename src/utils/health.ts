//src/utils/health.ts
import type { ChartPeriod } from "@/services/healthService";
import type {
  BloodGlucoseRecord,
  BloodPressureRecord,
  HealthIndicatorType,
  HealthRecord,
  HeartRateRecord,
} from "@/types/HealthRecord";
import { formatDayLabel, formatTimeOfDay } from "@/utils/date";
import { Ionicons } from "@expo/vector-icons";

/** Order used on the Health tab (matches the Figma cards). */
export const INDICATOR_ORDER: HealthIndicatorType[] = ["bloodPressure", "bloodGlucose", "heartRate"];

export const INDICATOR_LABELS: Record<HealthIndicatorType, string> = {
  bloodPressure: "Blood pressure",
  bloodGlucose: "Blood glucose",
  heartRate: "Heart rate",
};

export const PERIOD_OPTIONS: { value: ChartPeriod; label: string }[] = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "3m", label: "3 months" },
];

export const DIRECTION_ICON: Record<ReadingDirection, keyof typeof Ionicons.glyphMap> = {
  up: "arrow-up",
  down: "arrow-down",
  steady: "arrow-forward",
};

export function periodLabel(period: ChartPeriod): string {
  return PERIOD_OPTIONS.find((o) => o.value === period)?.label ?? period;
}

/** "128/82 mmHg", "98 mg/dL", "72 bpm". */
export function formatReading(record: HealthRecord): string {
  return record.type === "bloodPressure"
    ? `${record.systolic}/${record.diastolic} ${record.unit}`
    : `${record.value} ${record.unit}`;
}

/** "Today, 7:30 AM" / "Yesterday, 8:00 AM" / "3 Aug 2026, 8:00 AM". */
export function formatReadingTime(record: Pick<HealthRecord, "recordedAt">): string {
  const date = record.recordedAt.toDate();
  return `${formatDayLabel(date)}, ${formatTimeOfDay(date)}`;
}

// ----------------------------------------------------------------------
// Status (reference ranges)
// ----------------------------------------------------------------------

export type ReadingLevel = "normal" | "attention";
export type ReadingDirection = "up" | "down" | "steady";

export interface ReadingStatus {
  level: ReadingLevel;
  direction: ReadingDirection;
  /** Plain-language line shown under the value, e.g. "slightly elevated". */
  note: string;
}

const NORMAL: ReadingStatus = { level: "normal", direction: "steady", note: "within normal range" };
const SLIGHTLY_HIGH: ReadingStatus = { level: "attention", direction: "up", note: "slightly elevated" };
const HIGH: ReadingStatus = { level: "attention", direction: "up", note: "above normal range" };
const LOW: ReadingStatus = { level: "attention", direction: "down", note: "below normal range" };

type GlucoseUnit = BloodGlucoseRecord["unit"];

function glucoseIn(record: BloodGlucoseRecord, unit: GlucoseUnit): number {
  if (record.unit === unit) return record.value;
  return unit === "mmol/L" ? record.value / 18.016 : record.value * 18.016;
}

/**
 * General adult reference ranges used only to flag readings for attention.
 * They are NOT a diagnosis (proposal 1.4). Confirm the thresholds against a
 * trusted source before release; blood glucose in particular depends on
 * whether the reading was fasting, which the app does not record.
 */
export function classifyReading(record: HealthRecord): ReadingStatus {
  switch (record.type) {
    case "bloodPressure": {
      const { systolic: s, diastolic: d } = record;
      if (s >= 140 || d >= 90) return HIGH;
      if (s >= 130 || d >= 80) return SLIGHTLY_HIGH;
      if (s < 90 || d < 60) return LOW;
      return NORMAL;
    }
    case "heartRate": {
      if (record.value > 100) return HIGH;
      if (record.value < 60) return LOW;
      return NORMAL;
    }
    case "bloodGlucose": {
      const mmol = glucoseIn(record, "mmol/L");
      if (mmol > 11.1) return HIGH;
      if (mmol > 7.8) return SLIGHTLY_HIGH;
      if (mmol < 3.9) return LOW;
      return NORMAL;
    }
  }
}

// ----------------------------------------------------------------------
// Chart and average (FR13). Records are passed newest first, as
// getHealthRecords returns them.
// ----------------------------------------------------------------------

export interface ChartSeries {
  label: string;
  dashed?: boolean;
  points: { t: number; y: number }[];
}

const isBP = (r: HealthRecord): r is BloodPressureRecord => r.type === "bloodPressure";
const isHR = (r: HealthRecord): r is HeartRateRecord => r.type === "heartRate";
const isGlucose = (r: HealthRecord): r is BloodGlucoseRecord => r.type === "bloodGlucose";

const oldestFirst = (a: HealthRecord, b: HealthRecord) =>
  a.recordedAt.toMillis() - b.recordedAt.toMillis();

/** Unit shown for the chart; glucose follows the newest reading's unit. */
export function chartUnit(records: HealthRecord[]): string {
  return records.length > 0 ? records[0].unit : "";
}

export function chartSeries(records: HealthRecord[]): ChartSeries[] {
  if (records.length === 0) return [];
  const ordered = [...records].sort(oldestFirst);
  const newest = records[0];

  if (newest.type === "bloodPressure") {
    const bp = ordered.filter(isBP);
    return [
      { label: "Systolic", points: bp.map((r) => ({ t: r.recordedAt.toMillis(), y: r.systolic })) },
      { label: "Diastolic", dashed: true, points: bp.map((r) => ({ t: r.recordedAt.toMillis(), y: r.diastolic })) },
    ];
  }
  if (newest.type === "heartRate") {
    return [
      {
        label: INDICATOR_LABELS.heartRate,
        points: ordered.filter(isHR).map((r) => ({ t: r.recordedAt.toMillis(), y: r.value })),
      },
    ];
  }
  const unit = newest.unit;
  return [
    {
      label: INDICATOR_LABELS.bloodGlucose,
      points: ordered
        .filter(isGlucose)
        .map((r) => ({ t: r.recordedAt.toMillis(), y: glucoseIn(r, unit) })),
    },
  ];
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** "124/80 mmHg", "72 bpm", "5.6 mmol/L". Null when there are no readings. */
export function averageReading(records: HealthRecord[]): string | null {
  if (records.length === 0) return null;
  const newest = records[0];

  if (newest.type === "bloodPressure") {
    const bp = records.filter(isBP);
    return `${Math.round(mean(bp.map((r) => r.systolic)))}/${Math.round(mean(bp.map((r) => r.diastolic)))} mmHg`;
  }
  if (newest.type === "heartRate") {
    return `${Math.round(mean(records.filter(isHR).map((r) => r.value)))} bpm`;
  }
  const unit = newest.unit;
  const avg = mean(records.filter(isGlucose).map((r) => glucoseIn(r, unit)));
  return `${unit === "mmol/L" ? avg.toFixed(1) : Math.round(avg)} ${unit}`;
}

// ----------------------------------------------------------------------
// Trend (FR13). Compares the newer half of the readings with the older half.
// ----------------------------------------------------------------------

export interface ReadingTrend {
  direction: ReadingDirection;
  /** "Trending up" / "Trending down" / "Holding steady" */
  note: string;
  /** e.g. "Systolic +8 mmHg compared with earlier readings" */
  detail: string;
  readingCount: number;
}

/** Fewer readings than this say nothing useful about a trend. */
export const MIN_READINGS_FOR_TREND = 7;

interface TrendMetric {
  label: string;
  unit: string;
  /** Smallest average change that counts as "not steady". */
  threshold: number;
  decimals: number;
  older: number[];
  newer: number[];
}

const TREND_NOTE: Record<ReadingDirection, string> = {
  up: "Trending up",
  down: "Trending down",
  steady: "Holding steady",
};

/**
 * Direction of the readings over the chosen period. Records are passed newest first,
 * as getHealthRecords returns them. Returns null when there are too few readings.
 *
 * The oldest half and the newest half (the middle reading is ignored when the count
 * is odd) are averaged and compared. A change smaller than the indicator's threshold
 * counts as steady. Blood pressure is judged on whichever of systolic or diastolic moved more.
 * It says which way the numbers are moving, not whether that is good or bad.
 */
export function readingTrend(records: HealthRecord[]): ReadingTrend | null {
  if (records.length < MIN_READINGS_FOR_TREND) return null;

  const ordered = [...records].sort(oldestFirst);
  const half = Math.floor(ordered.length / 2);
  const olderRecs = ordered.slice(0, half);
  const newerRecs = ordered.slice(ordered.length - half);
  const newest = records[0];

  let metrics: TrendMetric[];
  if (newest.type === "bloodPressure") {
    const older = olderRecs.filter(isBP);
    const newer = newerRecs.filter(isBP);
    metrics = [
      { label: "Systolic", unit: "mmHg", threshold: 5, decimals: 0, older: older.map((r) => r.systolic), newer: newer.map((r) => r.systolic) },
      { label: "Diastolic", unit: "mmHg", threshold: 3, decimals: 0, older: older.map((r) => r.diastolic), newer: newer.map((r) => r.diastolic) },
    ];
  } else if (newest.type === "heartRate") {
    metrics = [
      {
        label: INDICATOR_LABELS.heartRate,
        unit: "bpm",
        threshold: 5,
        decimals: 0,
        older: olderRecs.filter(isHR).map((r) => r.value),
        newer: newerRecs.filter(isHR).map((r) => r.value),
      },
    ];
  } else {
    // Glucose can be logged in either unit, so compare everything in the newest reading's unit.
    const unit = newest.unit;
    metrics = [
      {
        label: INDICATOR_LABELS.bloodGlucose,
        unit,
        threshold: unit === "mmol/L" ? 0.5 : 9,
        decimals: unit === "mmol/L" ? 1 : 0,
        older: olderRecs.filter(isGlucose).map((r) => glucoseIn(r, unit)),
        newer: newerRecs.filter(isGlucose).map((r) => glucoseIn(r, unit)),
      },
    ];
  }

  // Pick the metric that moved the most relative to its own threshold.
  let best: { metric: TrendMetric; delta: number; score: number } | null = null;
  for (const metric of metrics) {
    if (metric.older.length === 0 || metric.newer.length === 0) continue;
    const delta = mean(metric.newer) - mean(metric.older);
    const score = Math.abs(delta) / metric.threshold;
    if (!best || score > best.score) best = { metric, delta, score };
  }
  if (!best) return null;

  const { metric, delta, score } = best;
  const direction: ReadingDirection = score < 1 ? "steady" : delta > 0 ? "up" : "down";

  const detail =
    direction === "steady"
      ? "Little change compared with earlier readings"
      : `${metric.label} ${delta > 0 ? "+" : "-"}${Math.abs(delta).toFixed(metric.decimals)} ${metric.unit} compared with earlier readings`;

  return { direction, note: TREND_NOTE[direction], detail, readingCount: records.length };
}