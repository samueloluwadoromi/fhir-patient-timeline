import { ageInYears } from '../domain/dates';
import type { LabResult, PatientContext, ReferenceRange } from '../domain/types';
import { findIllustrativeRange } from './referenceRanges';

export type LabFlag = 'high' | 'low' | 'normal' | 'not-evaluated';

export type NotEvaluatedReason =
  /** Neither the Observation nor the illustrative table has a usable numeric range. */
  | 'no-range'
  /** The result's unit differs from the range's unit, or either unit is missing. */
  | 'unit-mismatch'
  /** Coded/free-text result, or a qualified value such as "<5". */
  | 'non-numeric';

/** What a flag rests on: a range comparison here, or the lab's own reported call. */
export type FlagBasis = 'range' | 'reported';

export interface LabFlagResult {
  flag: LabFlag;
  reason: NotEvaluatedReason | null;
  basis: FlagBasis | null;
  /** The range that was (or would have been) applied, for display. */
  range: ReferenceRange | null;
}

/** Single source for flag wording; the UI pairs it with an icon so meaning is never colour-only. */
export const FLAG_LABELS: Record<LabFlag, string> = {
  high: 'High',
  low: 'Low',
  normal: 'Normal',
  'not-evaluated': 'Not evaluated',
};

export const FLAG_BASIS_NOTES: Record<FlagBasis, string | null> = {
  range: null,
  reported: 'as reported by the lab',
};

export const NOT_EVALUATED_REASON_LABELS: Record<NotEvaluatedReason, string> = {
  'no-range': 'no reference range available',
  'unit-mismatch': 'unit mismatch — not evaluated',
  'non-numeric': 'result is not a plain number',
};

const LOINC_SYSTEM = 'http://loinc.org';

function hasNumericBound(range: ReferenceRange): boolean {
  return range.low !== null || range.high !== null;
}

/**
 * Whether a range is for this patient on the result's date. A restriction the patient
 * cannot be checked against (unknown sex, unknown age) means "does not apply".
 */
export function rangeAppliesTo(
  range: ReferenceRange,
  patient: PatientContext,
  effective: string | null,
): boolean {
  const { appliesTo } = range;
  if (!appliesTo) return true;
  if (appliesTo.sex !== null && appliesTo.sex !== patient.gender) return false;
  if (appliesTo.ageYears !== null) {
    // Age on the result's own calendar date; an undated result is judged as of today.
    const age = ageInYears(patient.birthDate, effective ?? undefined);
    if (age === null) return false;
    const { low, high } = appliesTo.ageYears;
    if ((low !== null && age < low) || (high !== null && age > high)) return false;
  }
  return true;
}

/** The Observation's own applicable range wins; otherwise fall back to the illustrative table. */
export function resolveReferenceRange(
  lab: LabResult,
  patient: PatientContext,
): ReferenceRange | null {
  const own = lab.referenceRanges.find(
    (range) => hasNumericBound(range) && rangeAppliesTo(range, patient, lab.effective),
  );
  if (own) return own;
  const { system, code } = lab.concept;
  if (code === null || (system !== null && system !== LOINC_SYSTEM)) return null;
  const illustrative = findIllustrativeRange(code, patient.gender);
  if (!illustrative) return null;
  return {
    low: illustrative.low,
    high: illustrative.high,
    unit: illustrative.unit,
    text: null,
    source: 'illustrative',
    appliesTo: null,
  };
}

/**
 * Flags a lab result against its reference range. Unit safety: values are compared only
 * when the result's unit and the range's unit are both known and identical (UCUM codes are
 * case-sensitive, so the comparison is exact). When no safe comparison is possible, the
 * lab's own interpretation (H/L/N) is used if it sent one, labelled as such; otherwise the
 * result is "not evaluated" — a wrong "Normal" is worse than no flag.
 */
export function evaluateLab(lab: LabResult, patient: PatientContext): LabFlagResult {
  const range = resolveReferenceRange(lab, patient);
  const computed = compareWithRange(lab, range);
  if (computed.flag === 'not-evaluated' && lab.reportedFlag !== null) {
    return { flag: lab.reportedFlag, reason: null, basis: 'reported', range };
  }
  return computed;
}

function compareWithRange(lab: LabResult, range: ReferenceRange | null): LabFlagResult {
  const notEvaluated = (reason: NotEvaluatedReason): LabFlagResult => ({
    flag: 'not-evaluated',
    reason,
    basis: null,
    range,
  });

  if (!lab.quantity || lab.quantity.comparator !== null) return notEvaluated('non-numeric');
  if (!range) return notEvaluated('no-range');

  const resultUnit = lab.quantity.unitCode ?? lab.quantity.unit;
  if (resultUnit === null || range.unit === null || resultUnit !== range.unit) {
    return notEvaluated('unit-mismatch');
  }

  const { value } = lab.quantity;
  const flagged = (flag: LabFlag): LabFlagResult => ({ flag, reason: null, basis: 'range', range });
  if (range.low !== null && value < range.low) return flagged('low');
  if (range.high !== null && value > range.high) return flagged('high');
  return flagged('normal');
}
