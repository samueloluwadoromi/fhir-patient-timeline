// Runs the real normalization + flag pipeline over every committed patient file, so a
// regenerated dataset that breaks an assumption fails here rather than in the browser.
import type { Bundle, FhirResource } from 'fhir/r4';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluateLab } from '../src/clinical/flags';
import type { PatientSummary } from '../src/domain/types';
import { buildPatientRecord, splitBundle } from '../src/fhir/normalize';

const DATA_DIR = join(import.meta.dirname, '..', 'public', 'data', 'patients');
const index: PatientSummary[] = JSON.parse(readFileSync(join(DATA_DIR, 'index.json'), 'utf8'));

describe('bundled synthetic data', () => {
  it('has an index entry for every patient file and vice versa', () => {
    const files = readdirSync(DATA_DIR).filter(
      (name) => name.endsWith('.json') && name !== 'index.json',
    );
    expect(index.length).toBeGreaterThan(0);
    expect(files.sort()).toEqual(index.map((patient) => `${patient.id}.json`).sort());
  });

  it.each(index.map((patient) => [patient.name, patient] as const))(
    '%s normalizes and matches its index entry',
    (_name, summary) => {
      const bundle: Bundle<FhirResource> = JSON.parse(
        readFileSync(join(DATA_DIR, `${summary.id}.json`), 'utf8'),
      );
      const record = buildPatientRecord(splitBundle(bundle), summary.id);
      expect(record).not.toBeNull();
      expect(record!.patient).toEqual(summary);
      expect(record!.conditions.length).toBeGreaterThan(0);
      expect(record!.labs.length).toBeGreaterThan(0);
      for (const labResult of record!.labs) evaluateLab(labResult, record!.patient);
    },
  );

  it('exercises every flag outcome across the dataset', () => {
    const flags = new Set<string>();
    for (const summary of index) {
      const bundle: Bundle<FhirResource> = JSON.parse(
        readFileSync(join(DATA_DIR, `${summary.id}.json`), 'utf8'),
      );
      const record = buildPatientRecord(splitBundle(bundle), summary.id)!;
      for (const labResult of record.labs) {
        const result = evaluateLab(labResult, record.patient);
        flags.add(result.reason ? `${result.flag}:${result.reason}` : result.flag);
      }
    }
    expect([...flags].sort()).toEqual(
      expect.arrayContaining([
        'high',
        'low',
        'normal',
        'not-evaluated:no-range',
        'not-evaluated:non-numeric',
        'not-evaluated:unit-mismatch',
      ]),
    );
  });
});
