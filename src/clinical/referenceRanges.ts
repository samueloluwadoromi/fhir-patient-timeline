import type { Gender } from '../domain/types';

/**
 * ILLUSTRATIVE adult reference ranges, used only when an Observation carries no
 * referenceRange of its own (true of every Synthea lab result). They are simplified
 * teaching values: real laboratories publish their own ranges, which vary by method,
 * population, age and sex. Not for clinical use.
 *
 * Units are UCUM codes and must match the result's unit exactly or the result is
 * reported as "unit mismatch — not evaluated" (see flags.ts).
 */
export interface IllustrativeRange {
  loinc: string;
  label: string;
  unit: string;
  low: number | null;
  high: number | null;
  /** Restricts the range to one sex; omitted = applies to everyone. */
  sex?: Extract<Gender, 'male' | 'female'>;
  source: string;
}

export const ILLUSTRATIVE_RANGES: readonly IllustrativeRange[] = [
  // Fasting plasma glucose: normal 70–99 mg/dL (ADA Standards of Care, Diagnosis and
  // Classification of Diabetes). Synthea reports both the serum/plasma and blood codes.
  {
    loinc: '2345-7',
    label: 'Glucose (serum/plasma)',
    unit: 'mg/dL',
    low: 70,
    high: 99,
    source: 'ADA Standards of Care — fasting plasma glucose',
  },
  {
    loinc: '2339-0',
    label: 'Glucose (blood)',
    unit: 'mg/dL',
    low: 70,
    high: 99,
    source: 'ADA Standards of Care — fasting plasma glucose',
  },
  // HbA1c below 5.7% is the non-diabetic range (ADA); 5.7–6.4% is prediabetes.
  {
    loinc: '4548-4',
    label: 'Hemoglobin A1c',
    unit: '%',
    low: null,
    high: 5.6,
    source: 'ADA Standards of Care — HbA1c < 5.7%',
  },
  // NCEP ATP III: total cholesterol < 200 mg/dL desirable; LDL < 100 mg/dL optimal.
  {
    loinc: '2093-3',
    label: 'Total cholesterol',
    unit: 'mg/dL',
    low: null,
    high: 199,
    source: 'NCEP ATP III — desirable < 200 mg/dL',
  },
  {
    loinc: '18262-6',
    label: 'LDL cholesterol (direct)',
    unit: 'mg/dL',
    low: null,
    high: 99,
    source: 'NCEP ATP III — optimal < 100 mg/dL',
  },
  // Hemoglobin and creatinine ranges differ by sex (Mayo Clinic Laboratories adult values).
  {
    loinc: '718-7',
    label: 'Hemoglobin',
    unit: 'g/dL',
    low: 13.2,
    high: 16.6,
    sex: 'male',
    source: 'Mayo Clinic Laboratories — adult male',
  },
  {
    loinc: '718-7',
    label: 'Hemoglobin',
    unit: 'g/dL',
    low: 11.6,
    high: 15.0,
    sex: 'female',
    source: 'Mayo Clinic Laboratories — adult female',
  },
  {
    loinc: '2160-0',
    label: 'Creatinine (serum/plasma)',
    unit: 'mg/dL',
    low: 0.74,
    high: 1.35,
    sex: 'male',
    source: 'Mayo Clinic Laboratories — adult male',
  },
  {
    loinc: '2160-0',
    label: 'Creatinine (serum/plasma)',
    unit: 'mg/dL',
    low: 0.59,
    high: 1.04,
    sex: 'female',
    source: 'Mayo Clinic Laboratories — adult female',
  },
  {
    loinc: '38483-4',
    label: 'Creatinine (blood)',
    unit: 'mg/dL',
    low: 0.74,
    high: 1.35,
    sex: 'male',
    source: 'Mayo Clinic Laboratories — adult male',
  },
  {
    loinc: '38483-4',
    label: 'Creatinine (blood)',
    unit: 'mg/dL',
    low: 0.59,
    high: 1.04,
    sex: 'female',
    source: 'Mayo Clinic Laboratories — adult female',
  },
  // eGFR ≥ 60 mL/min/1.73m² is outside the CKD G3–G5 categories (KDIGO 2012). Synthea
  // also emits this code in plain mL/min, which exercises the unit-mismatch rule.
  {
    loinc: '33914-3',
    label: 'eGFR (MDRD)',
    unit: 'mL/min/{1.73_m2}',
    low: 60,
    high: null,
    source: 'KDIGO 2012 CKD guideline — G1–G2',
  },
];

/**
 * Finds the illustrative range for a LOINC code. Sex-specific ranges apply only when the
 * patient's sex matches; if a code has only sex-specific ranges and the sex is
 * other/unknown, no range is returned rather than guessing.
 */
export function findIllustrativeRange(loinc: string, sex: Gender): IllustrativeRange | null {
  const candidates = ILLUSTRATIVE_RANGES.filter((range) => range.loinc === loinc);
  return (
    candidates.find((range) => range.sex === sex) ??
    candidates.find((range) => range.sex === undefined) ??
    null
  );
}
