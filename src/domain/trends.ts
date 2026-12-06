import { evaluateLab, FLAG_LABELS, type LabFlagResult } from '../clinical/flags';
import { parseFhirDate } from './dates';
import { formatFhirDate, formatNumber, formatUnit } from './format';
import { labTestKey } from './labs';
import type { CodedConcept, LabQuantity, LabResult, PatientContext, ReferenceRange } from './types';

export interface TrendPoint {
  id: string;
  effective: string;
  /** Epoch milliseconds, for a time axis. */
  time: number;
  value: number;
  evaluation: LabFlagResult;
}

export interface LabTrend {
  key: string;
  concept: CodedConcept;
  /** Display unit of every plotted point. */
  unit: string | null;
  /** Oldest first. */
  points: TrendPoint[];
  /** Range for the band: the latest result's range, when it is in the plotted unit. */
  range: ReferenceRange | null;
  /** Numeric results left out because their unit differs from the latest result's. */
  excludedCount: number;
}

/** Need at least this many plottable results for a trend to mean anything. */
export const MIN_TREND_POINTS = 2;

interface PlottableResult {
  lab: LabResult;
  effective: string;
  time: number;
  quantity: LabQuantity;
}

const unitOf = (quantity: LabQuantity) => quantity.unitCode ?? quantity.unit;

/**
 * One trend per lab test with enough plain numeric, dated results. Unit safety: a series
 * only mixes results in the same unit as the latest one (eGFR, for example, appears in two
 * units); the rest are counted, not silently converted or plotted on the same axis.
 * Expects `labs` newest-first, as buildPatientRecord returns them.
 */
export function buildLabTrends(labs: LabResult[], patient: PatientContext): LabTrend[] {
  const byTest = new Map<string, PlottableResult[]>();
  for (const lab of labs) {
    const time = parseFhirDate(lab.effective);
    if (!lab.quantity || lab.quantity.comparator !== null || lab.effective === null) continue;
    if (time === null) continue;
    const key = labTestKey(lab);
    const result = { lab, effective: lab.effective, time, quantity: lab.quantity };
    byTest.set(key, [...(byTest.get(key) ?? []), result]);
  }

  const trends: LabTrend[] = [];
  for (const [key, results] of byTest) {
    const latest = results[0];
    const unit = unitOf(latest.quantity);
    const sameUnit = results.filter((result) => unitOf(result.quantity) === unit);
    if (sameUnit.length < MIN_TREND_POINTS) continue;
    const points = sameUnit
      .map(({ lab, effective, time, quantity }) => ({
        id: lab.id,
        effective,
        time,
        value: quantity.value,
        evaluation: evaluateLab(lab, patient),
      }))
      .sort((a, b) => a.time - b.time);
    const latestEvaluation = points[points.length - 1].evaluation;
    trends.push({
      key,
      concept: latest.lab.concept,
      unit: latest.quantity.unit ?? unit,
      points,
      // A mismatched range is not drawn: a band in the wrong unit is worse than none.
      range: latestEvaluation.reason === 'unit-mismatch' ? null : latestEvaluation.range,
      excludedCount: results.length - sameUnit.length,
    });
  }
  return trends.sort((a, b) => a.concept.display.localeCompare(b.concept.display));
}

/** Default selection: first test whose latest result is out of range, else one with a range. */
export function defaultTrendKey(trends: LabTrend[]): string | null {
  const latestFlag = (trend: LabTrend) => trend.points[trend.points.length - 1].evaluation.flag;
  return (
    trends.find((trend) => latestFlag(trend) === 'high' || latestFlag(trend) === 'low')?.key ??
    trends.find((trend) => trend.range !== null)?.key ??
    trends[0]?.key ??
    null
  );
}

/** A value in the trend's unit, rounded unless rounding would hide a flag (see formatNumber). */
export function formatTrendValue(trend: LabTrend, value: number): string {
  const text = formatNumber(value, [trend.range?.low ?? null, trend.range?.high ?? null]);
  const unit = formatUnit(trend.unit);
  return unit ? `${text} ${unit}` : text;
}

/** One-sentence text equivalent of the chart. */
export function describeTrend(trend: LabTrend): string {
  const first = trend.points[0];
  const last = trend.points[trend.points.length - 1];
  const values = trend.points.map((point) => point.value);
  return (
    `${trend.concept.display}: ${trend.points.length} results from ` +
    `${formatFhirDate(first.effective)} to ${formatFhirDate(last.effective)}, ranging ` +
    `${formatTrendValue(trend, Math.min(...values))} to ${formatTrendValue(trend, Math.max(...values))}. ` +
    `Latest ${formatTrendValue(trend, last.value)} (${FLAG_LABELS[last.evaluation.flag]}).`
  );
}

const TARGET_TICK_COUNT = 5;

/** A 1, 2 or 5 × 10ⁿ step giving about TARGET_TICK_COUNT ticks over `span`. */
function niceStep(span: number): number {
  const rough = span / (TARGET_TICK_COUNT - 1);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const multiple = [1, 2, 5, 10].find((candidate) => candidate * magnitude >= rough) ?? 10;
  return multiple * magnitude;
}

/**
 * Round-number y ticks covering every value and both range bounds, so the band and every
 * marker are on the chart. A non-negative series never gets a negative tick.
 */
export function yTicks(trend: LabTrend): number[] {
  const values = trend.points.map((point) => point.value);
  for (const bound of [trend.range?.low, trend.range?.high]) {
    if (bound !== null && bound !== undefined) values.push(bound);
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const step = niceStep(max - min || Math.abs(max) || 1);
  let start = Math.floor(min / step) * step;
  if (start === min) start -= step;
  if (min >= 0) start = Math.max(0, start);
  let end = Math.ceil(max / step) * step;
  if (end === max) end += step;
  const ticks: number[] = [];
  // Rounding through toPrecision removes float noise such as 0.30000000000000004.
  for (let tick = start; tick <= end + step / 2; tick += step)
    ticks.push(Number(tick.toPrecision(12)));
  return ticks;
}

/** Month steps for date ticks; the smallest giving at most MAX_DATE_TICKS ticks is used. */
const MONTH_STEPS = [1, 2, 3, 6, 12, 24, 36, 60, 120];
const MAX_DATE_TICKS = 6;

/**
 * Date-axis ticks on the first of a month (local time, as the labels are), so no two ticks
 * share a month label. Step grows (1, 2, 3, 6 months, 1 year …) with the series' span.
 */
export function timeTicks(trend: LabTrend): number[] {
  const first = new Date(trend.points[0].time);
  const last = new Date(trend.points[trend.points.length - 1].time);
  const spanMonths =
    (last.getFullYear() - first.getFullYear()) * 12 + last.getMonth() - first.getMonth();
  const step =
    MONTH_STEPS.find((months) => spanMonths / months < MAX_DATE_TICKS) ??
    MONTH_STEPS[MONTH_STEPS.length - 1];
  // Start at the first month boundary at or after the first point, aligned to the step.
  const startMonthIndex =
    first.getFullYear() * 12 +
    first.getMonth() +
    (first.getDate() > 1 || first.getHours() > 0 ? 1 : 0);
  const alignedStart = Math.ceil(startMonthIndex / step) * step;
  const ticks: number[] = [];
  for (let monthIndex = alignedStart; ; monthIndex += step) {
    const tick = new Date(Math.floor(monthIndex / 12), monthIndex % 12, 1).getTime();
    if (tick > last.getTime()) break;
    ticks.push(tick);
  }
  // All points inside one month: no boundary falls between them, so label the first point.
  return ticks.length > 0 ? ticks : [trend.points[0].time];
}
