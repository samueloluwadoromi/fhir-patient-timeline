import { describe, expect, it } from 'vitest';
import { summarizeRecord } from '../src/domain/summary';
import type { LabResult, PatientRecord } from '../src/domain/types';

function lab(
  id: string,
  code: string,
  display: string,
  value: number,
  unit: string,
  effective: string,
): LabResult {
  return {
    id,
    concept: { display, system: 'http://loinc.org', code },
    effective,
    quantity: { value, unit, unitCode: unit, comparator: null },
    valueText: null,
    referenceRanges: [],
    reportedFlag: null,
  };
}

const EMPTY: PatientRecord = {
  patient: {
    id: 'p',
    name: 'Test',
    birthDate: '1970-01-01',
    gender: 'female',
    activeConditionCount: 0,
  },
  conditions: [],
  medications: [],
  labs: [],
  truncatedSections: [],
};

const FULL: PatientRecord = {
  ...EMPTY,
  conditions: [
    {
      id: 'c1',
      concept: { display: 'Hypertension', system: null, code: null },
      clinicalStatus: 'active',
      isActive: true,
      onset: '2011-06-01',
      abatement: null,
      recorded: null,
    },
    {
      id: 'c2',
      concept: { display: 'Sinusitis', system: null, code: null },
      clinicalStatus: 'resolved',
      isActive: false,
      onset: '2015-03-01',
      abatement: '2015-03-20',
      recorded: null,
    },
  ],
  medications: [
    {
      id: 'm1',
      concept: { display: 'Metformin', system: null, code: null },
      status: 'active',
      startedOn: '2012-01-01',
      lastPrescribedOn: '2024-01-01',
      endedOn: null,
      requestCount: 3,
      dosage: null,
    },
    {
      id: 'm2',
      concept: { display: 'Aspirin', system: null, code: null },
      status: 'stopped',
      startedOn: '2013-01-01',
      lastPrescribedOn: '2013-01-01',
      endedOn: null,
      requestCount: 1,
      dosage: null,
    },
  ],
  // Newest first, as buildPatientRecord returns them.
  labs: [
    lab('g-new', '2345-7', 'Glucose [Mass/volume] in Serum or Plasma', 140, 'mg/dL', '2026-05-24'),
    lab('gb', '2339-0', 'Glucose [Mass/volume] in Blood', 50, 'mg/dL', '2026-05-24'),
    lab('hb', '718-7', 'Hemoglobin [Mass/volume] in Blood', 13, 'g/dL', '2026-04-27'),
    lab('x', 'X-1', 'Mystery analyte', 5, 'U/L', '2026-04-27'),
    lab('g-old', '2345-7', 'Glucose [Mass/volume] in Serum or Plasma', 80, 'mg/dL', '2020-01-01'),
  ],
};

describe('summarizeRecord', () => {
  it('counts active items, latest tests and out-of-range latest results', () => {
    const summary = summarizeRecord(FULL);
    expect(summary.activeConditionCount).toBe(1);
    expect(summary.activeMedicationCount).toBe(1);
    expect(summary.latestLabCount).toBe(4);
    expect(
      summary.outOfRange.map(({ lab: result, evaluation }) => [result.id, evaluation.flag]),
    ).toEqual([
      ['g-new', 'high'],
      ['gb', 'low'],
    ]);
    expect(summary.latestActivity).toBe('2026-05-24');
  });

  it('handles a record with nothing in it', () => {
    expect(summarizeRecord(EMPTY)).toEqual({
      activeConditionCount: 0,
      activeMedicationCount: 0,
      latestLabCount: 0,
      outOfRange: [],
      latestActivity: null,
    });
  });
});
