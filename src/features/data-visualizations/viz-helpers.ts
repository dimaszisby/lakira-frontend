import type {
  BucketAlias,
  FillMode,
  RelativeLast,
  TimeRangeValue,
  VizQuery,
  VizResponse,
  VizSeries,
} from "./types";

export const DEFAULT_TZ = "Asia/Jakarta";
export const DEFAULT_FILL: FillMode = "none";

export function buildVizQuery(
  range: TimeRangeValue,
  bucket: BucketAlias,
  tz: string = DEFAULT_TZ,
  fill: FillMode = DEFAULT_FILL,
): VizQuery {
  return range.mode === "relative"
    ? { last: range.last as RelativeLast, bucket, tz, fill }
    : { start: range.start, end: range.end, bucket, tz, fill };
}

export function toTimeUnit(bucket: BucketAlias): "hour" | "day" | "week" | "month" | "year" {
  switch (bucket) {
    case "1h":
      return "hour";
    case "1d":
      return "day";
    case "1w":
      return "week";
    case "1m":
      return "month";
    case "1y":
      return "year";
  }
}

export type XY = { x: Date | string | number; y: number | null };

// A bucket label is a wall time in the requested zone written with a "Z", not an instant
// (lakira-backend ADR-0062, decision 2): Jakarta's local midnight on 1 Dec is
// "2025-12-01T00:00:00Z". The chart's date adapter shows dates in the browser's zone, so the label
// becomes a browser-local Date with the same wall time. Known limit: on an hourly chart, a wall
// time the browser's own zone skips (its spring-forward hour) moves by an hour. Fixing that needs
// a zone-aware adapter, a new dependency.
function bucketLabelToLocal(iso: string): Date {
  const utc = new Date(iso);
  if (Number.isNaN(utc.getTime())) return utc;
  return new Date(
    utc.getUTCFullYear(),
    utc.getUTCMonth(),
    utc.getUTCDate(),
    utc.getUTCHours(),
    utc.getUTCMinutes(),
    utc.getUTCSeconds(),
  );
}

export function seriesToXY(series: VizSeries[]): XY[] {
  // keep gaps with NaN (Chart.js draws holes for NaN)
  return series.map((s) => ({
    x: bucketLabelToLocal(s.bucketStartISO),
    y: s.value == null ? Number.NaN : Number(s.value),
  }));
}

export function isAllMissing(xs: XY[]) {
  // Treat NaN as missing
  return xs.length === 0 || xs.every((p) => !Number.isFinite(p.y as number));
}

// A fixed locale, and dates that do not depend on the process's zone (bucket labels are read in
// UTC, ranges in the response's zone): the dashboard renders this on the server as
// well as in the browser, and the two must write the same text (kit chart-text-summary, D-02).
const SUMMARY_LOCALE = "en-GB";
const FIGURE = new Intl.NumberFormat(SUMMARY_LOCALE, { maximumFractionDigits: 2 });
const SMALL_FIGURE = new Intl.NumberFormat(SUMMARY_LOCALE, { maximumSignificantDigits: 2 });

// A metric's figure as people read it: at most two decimals. An average arrives with every decimal
// the division gave it (#332). A value too small for that keeps two digits, so it does not read 0.
export const formatFigure = (value: number): string =>
  (value !== 0 && Math.abs(value) < 0.01 ? SMALL_FIGURE : FIGURE).format(value);

const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

// The chart's text alternative, required by docs/reference/accessibility-baseline.md § 7.3.
// The span is the first to the last bucket, which is what the x axis draws; meta.range's end is
// exclusive and would overstate it. A figure the backend could not compute is left out.
export function buildChartSummary(data: VizResponse, goalValue?: number | null): string {
  const unit = typeof data.meta.unit === "string" ? data.meta.unit.trim() : "";
  const withUnit = (n: number) => `${formatFigure(n)}${unit ? ` ${unit}` : ""}`;

  const figures = (
    [
      ["average", data.stats.average],
      ["minimum", data.stats.min],
      ["maximum", data.stats.max],
    ] as const
  ).flatMap(([name, value]) => (isFiniteNumber(value) ? [`${name} ${withUnit(value)}`] : []));

  const count = toNumberOr(data.stats.count);
  const logs = `${count} ${count === 1 ? "log" : "logs"}`;
  const body = figures.length > 0 ? `${figures.join(", ")}, from ${logs}` : logs;
  const goal = isFiniteNumber(goalValue) ? ` Goal ${withUnit(goalValue)}.` : "";

  return `${describeSpan(data.series)}: ${body}.${goal}`;
}

function summaryDateFormat(tz: string): Intl.DateTimeFormat {
  const options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
  try {
    return new Intl.DateTimeFormat(SUMMARY_LOCALE, { ...options, timeZone: tz });
  } catch {
    return new Intl.DateTimeFormat(SUMMARY_LOCALE, { ...options, timeZone: "UTC" });
  }
}

// Bucket labels are wall times written with a "Z" (see bucketLabelToLocal), so reading them in UTC
// gives back the labelled day. Reading them in meta.tz named the day before west of UTC.
function describeSpan(series: VizSeries[]): string {
  const format = summaryDateFormat("UTC");
  const formatBucket = (iso: string | undefined) => {
    const ms = iso ? Date.parse(iso) : Number.NaN;
    return Number.isFinite(ms) ? format.format(ms) : "";
  };
  const first = formatBucket(series[0]?.bucketStartISO);
  const last = formatBucket(series.at(-1)?.bucketStartISO);
  if (!first || !last) return "Over the selected range";
  return first === last ? `On ${first}` : `From ${first} to ${last}`;
}

// A range the backend reports, as dates in its time zone. Both ends are real instants and the end
// is exclusive: a range ends where its last bucket ends (lakira-backend
// src/features/public/analytics/domain/fallback-range.ts, ADR-0062 there). So the last day shown
// is the one just before the end. Null when either end does not parse.
export function describeRange(range: { startISO: string; endISO: string }, tz: string) {
  const start = Date.parse(range.startISO);
  const end = Date.parse(range.endISO);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;

  const format = summaryDateFormat(tz);
  const first = format.format(start);
  const last = format.format(Math.max(start, end - 1));
  return first === last ? first : `${first} – ${last}`;
}

// Some backends may send count as string (e.g., pg bitstring mishap). Normalize.
export function toNumberOr<T extends number | string | null | undefined>(v: T, fallback = 0) {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : fallback;
}
