import type { LabResult } from './types';

/** Identity of a lab test across results: coding system + code, else its display text. */
export function labTestKey(lab: LabResult): string {
  const { system, code, display } = lab.concept;
  return code !== null ? `${system ?? ''}|${code}` : `text|${display.toLowerCase()}`;
}

/**
 * One result per test: the newest. Expects `labs` newest-first (as buildPatientRecord
 * returns them), so the first result seen for each test is the latest.
 */
export function latestResultPerTest(labs: LabResult[]): LabResult[] {
  const latest = new Map<string, LabResult>();
  for (const lab of labs) {
    const key = labTestKey(lab);
    if (!latest.has(key)) latest.set(key, lab);
  }
  return [...latest.values()];
}
