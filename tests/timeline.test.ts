import { describe, expect, it } from 'vitest';
import { buildTimeline } from '../src/domain/timeline';
import type { LabResult, MedicationItem, PatientRecord } from '../src/domain/types';

function lab(id: string, value: number, effective: string | null, code = '2345-7'): LabResult {
  return {
    id,
    concept: {
      display: code === '2345-7' ? 'Glucose' : 'Albumin',
      system: 'http://loinc.org',
      code,
    },
    effective,
    quantity: { value, unit: 'mg/dL', unitCode: 'mg/dL', comparator: null },
    valueText: null,
    referenceRanges: [],
    reportedFlag: null,
  };
}

const MEDICATION: MedicationItem = {
  id: 'm1',
  concept: { display: 'Metformin', system: null, code: null },
  status: 'stopped',
  startedOn: '2012-01-01',
  lastPrescribedOn: '2014-01-01',
  endedOn: null,
  requestCount: 3,
  dosage: null,
};

function record(overrides: Partial<PatientRecord> = {}): PatientRecord {
  return {
    patient: {
      id: 'p',
      name: 'Test',
      birthDate: '1970-01-01',
      gender: 'female',
      activeConditionCount: 1,
    },
    conditions: [
      {
        id: 'c1',
        concept: { display: 'Sinusitis', system: null, code: null },
        clinicalStatus: 'resolved',
        isActive: false,
        onset: '2015-03-01',
        abatement: '2015-03-20',
        recorded: null,
      },
      {
        id: 'c2',
        concept: { display: 'Hypertension', system: null, code: null },
        clinicalStatus: 'active',
        isActive: true,
        onset: null,
        abatement: null,
        recorded: '2011-06-01',
      },
    ],
    medications: [MEDICATION],
    labs: [
      lab('l1', 150, '2016-05-04T10:00:00-05:00'),
      lab('l2', 4, '2016-05-04T10:05:00-05:00', '1751-7'),
      lab('l3', 90, '2014-01-01T03:30:00+14:00'),
    ],
    truncatedSections: [],
    ...overrides,
  };
}

describe('buildTimeline', () => {
  it('orders every event newest first', () => {
    const titles = buildTimeline(record()).map((event) => [event.date?.slice(0, 10), event.title]);
    expect(titles).toEqual([
      ['2016-05-04', 'Lab results: 2 tests'],
      ['2015-03-20', 'Resolved: Sinusitis'],
      ['2015-03-01', 'Diagnosed: Sinusitis'],
      ['2014-01-01', 'Lab results: 1 test'],
      ['2012-01-01', 'Started: Metformin'],
      ['2011-06-01', 'Diagnosed: Hypertension'],
    ]);
  });

  it('groups labs by the recorded calendar day and counts out-of-range results', () => {
    const [labDay] = buildTimeline(record());
    expect(labDay.kind).toBe('lab');
    expect(labDay.summary).toBe('1 out of range');
    expect(labDay.labs.map((entry) => [entry.name, entry.value, entry.evaluation.flag])).toEqual([
      ['Albumin', '4 mg/dL', 'not-evaluated'],
      ['Glucose', '150 mg/dL', 'high'],
    ]);
    // 03:30 on the 1st at +14:00 is 31 Dec in UTC; the recorded day must win.
    expect(buildTimeline(record()).find((event) => event.labs[0]?.id === 'l3')?.date).toBe(
      '2014-01-01',
    );
  });

  it('never invents a medication end date', () => {
    const events = buildTimeline(record());
    expect(events.some((event) => event.title.startsWith('Stopped'))).toBe(false);
    expect(events.find((event) => event.kind === 'medication')?.summary).toBe(
      'Prescribed 3 times, last on 1 Jan 2014. Now stopped; end date not recorded',
    );

    const ended = buildTimeline(
      record({ medications: [{ ...MEDICATION, endedOn: '2014-06-01', requestCount: 1 }] }),
    ).filter((event) => event.kind === 'medication');
    expect(ended.map((event) => [event.title, event.summary])).toEqual([
      ['Stopped: Metformin', null],
      ['Started: Metformin', null],
    ]);
  });

  it('falls back to the recorded date and labels it; undated events go last', () => {
    const events = buildTimeline(record({ labs: [lab('x', 80, null)] }));
    expect(events.find((event) => event.title === 'Diagnosed: Hypertension')?.summary).toBe(
      'Date recorded',
    );
    expect(events.at(-1)).toMatchObject({ date: null, title: 'Lab results: 1 test' });
  });

  it('is empty for an empty record', () => {
    expect(buildTimeline(record({ conditions: [], medications: [], labs: [] }))).toEqual([]);
  });
});
