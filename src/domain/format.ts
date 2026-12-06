import type { Gender, LabResult, ReferenceRange } from './types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Formats a FHIR date/dateTime as "5 Dec 2026" (day-month-year is unambiguous across
 * locales). Uses the calendar date written in the value, so a timestamp is never shifted
 * to a different day by the viewer's time zone. Partial dates stay partial ("May 2010").
 */
export function formatFhirDate(value: string | null): string {
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(value ?? '');
  if (!match) return 'Unknown date';
  const [, year, month, day] = match;
  if (!month) return year;
  const monthName = MONTHS[Number(month) - 1];
  if (!monthName) return 'Unknown date';
  return day ? `${Number(day)} ${monthName} ${year}` : `${monthName} ${year}`;
}

/** "Nov 2025" for a time-axis tick (epoch ms); same month names as formatFhirDate. */
export function formatMonthYear(epochMilliseconds: number): string {
  const date = new Date(epochMilliseconds);
  return `${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

/** UCUM codes whose readable form no general rule produces. */
const UNIT_DISPLAY: Record<string, string> = {
  'mL/min/{1.73_m2}': 'mL/min/1.73 m²',
};
const SUPERSCRIPT_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/**
 * A UCUM unit as a person reads it: "10*3/uL" → "×10³/µL", "u[IU]/mL" → "µIU/mL",
 * "{nominal}" → "". Annotations in braces carry no unit meaning in UCUM, so they are
 * dropped, unless one stands in for the unit itself ("{cells}/[HPF]" → "cells/HPF"). Display only: every unit
 * comparison (flags, trends) still uses the raw code.
 */
export function formatUnit(unit: string | null): string {
  if (!unit) return '';
  const known = UNIT_DISPLAY[unit];
  if (known !== undefined) return known;
  // An annotation standing alone on one side of "/" is the unit itself ("{cells}/[HPF]"),
  // so its text is kept; elsewhere it only qualifies a real unit and is dropped.
  const standalone = unit.includes('/') && /(^|\/)\{[^}]*\}(?=\/|$)/.test(unit);
  return unit
    .replace(/\{([^}]*)\}/g, standalone ? '$1' : '')
    .replace(/[[\]]/g, '')
    .replace(
      /10\*(\d+)/g,
      (_match, exponent: string) =>
        `×10${[...exponent].map((digit) => SUPERSCRIPT_DIGITS[Number(digit)]).join('')}`,
    )
    .replace(/(^|[^A-Za-z])u(?=(?:L|g|mol|m|s|IU|U|eq)(?![A-Za-z]))/g, '$1µ')
    .trim();
}

export const GENDER_LABELS: Record<Gender, string> = {
  male: 'Male',
  female: 'Female',
  other: 'Other',
  unknown: 'Unknown',
};

const DISPLAY_DECIMALS = 2;
const decimalFormat = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: DISPLAY_DECIMALS,
  useGrouping: false,
});

/**
 * Rounds for reading (Synthea emits values like 88.008). If rounding would make the value
 * look equal to a range bound it was flagged against (e.g. 99.004 shown as "99" next to
 * "≤ 99"), the full value is shown instead, so the flag never appears to contradict it.
 */
export function formatNumber(value: number, boundsToDistinguish: (number | null)[] = []): string {
  const rounded = decimalFormat.format(value);
  const collides = boundsToDistinguish.some(
    (bound) => bound !== null && bound !== value && rounded === decimalFormat.format(bound),
  );
  return collides ? String(value) : rounded;
}

export function formatLabValue(lab: LabResult, range: ReferenceRange | null = null): string {
  if (lab.quantity) {
    const { comparator, value, unit } = lab.quantity;
    const number = formatNumber(value, [range?.low ?? null, range?.high ?? null]);
    return [comparator ? `${comparator}${number}` : number, formatUnit(unit)]
      .filter(Boolean)
      .join(' ');
  }
  return lab.valueText ?? 'No value';
}

/** Bounds are inclusive (see flags.ts), so one-sided ranges read "≤ 99" / "≥ 60". */
export function formatReferenceRange(range: ReferenceRange | null): string {
  if (!range) return 'None';
  const readableUnit = formatUnit(range.unit);
  const unit = readableUnit ? ` ${readableUnit}` : '';
  if (range.low !== null && range.high !== null) return `${range.low}–${range.high}${unit}`;
  if (range.high !== null) return `≤ ${range.high}${unit}`;
  if (range.low !== null) return `≥ ${range.low}${unit}`;
  return range.text ?? 'None';
}
