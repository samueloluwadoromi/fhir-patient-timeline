import { describe, expect, it } from 'vitest';
import { evaluateLab, resolveReferenceRange } from '../src/clinical/flags';
import { ILLUSTRATIVE_RANGES, findIllustrativeRange } from '../src/clinical/referenceRanges';
import type { LabResult, PatientContext } from '../src/domain/types';

const person = (gender: PatientContext['gender']): PatientContext => ({
  gender,
  birthDate: '1980-06-15',
});
const MALE = person('male');
const FEMALE = person('female');

function lab(overrides: Partial<LabResult> & { value?: number; unit?: string | null }): LabResult {
  const { value = 100, unit = 'mg/dL', ...rest } = overrides;
  return {
    id: 'o1',
    concept: { display: 'Glucose', system: 'http://loinc.org', code: '2345-7' },
    effective: '2020-01-01',
    quantity: { value, unit, unitCode: unit, comparator: null },
    valueText: null,
    referenceRanges: [],
    reportedFlag: null,
    ...rest,
  };
}

describe('evaluateLab with illustrative ranges (glucose 70–99 mg/dL)', () => {
  it('flags high, low and normal, with inclusive boundaries', () => {
    expect(evaluateLab(lab({ value: 150 }), FEMALE).flag).toBe('high');
    expect(evaluateLab(lab({ value: 50 }), FEMALE).flag).toBe('low');
    expect(evaluateLab(lab({ value: 85 }), FEMALE).flag).toBe('normal');
    expect(evaluateLab(lab({ value: 70 }), FEMALE).flag).toBe('normal');
    expect(evaluateLab(lab({ value: 99 }), FEMALE).flag).toBe('normal');
    expect(evaluateLab(lab({ value: 99.1 }), FEMALE).flag).toBe('high');
  });

  it('reports the illustrative range it used', () => {
    expect(evaluateLab(lab({ value: 85 }), MALE)).toEqual({
      flag: 'normal',
      reason: null,
      basis: 'range',
      range: {
        low: 70,
        high: 99,
        unit: 'mg/dL',
        text: null,
        source: 'illustrative',
        appliesTo: null,
      },
    });
  });

  it('handles one-sided ranges (HbA1c high-only, eGFR low-only)', () => {
    const a1c = { display: 'HbA1c', system: 'http://loinc.org', code: '4548-4' };
    expect(evaluateLab(lab({ concept: a1c, value: 6.1, unit: '%' }), MALE).flag).toBe('high');
    expect(evaluateLab(lab({ concept: a1c, value: 2, unit: '%' }), MALE).flag).toBe('normal');
    const egfr = { display: 'eGFR', system: 'http://loinc.org', code: '33914-3' };
    expect(
      evaluateLab(lab({ concept: egfr, value: 45, unit: 'mL/min/{1.73_m2}' }), MALE).flag,
    ).toBe('low');
  });
});

describe('evaluateLab unit safety', () => {
  it('does not evaluate when units differ (Synthea eGFR in mL/min)', () => {
    const egfr = { display: 'eGFR', system: 'http://loinc.org', code: '33914-3' };
    expect(evaluateLab(lab({ concept: egfr, value: 10, unit: 'mL/min' }), MALE)).toMatchObject({
      flag: 'not-evaluated',
      reason: 'unit-mismatch',
    });
  });

  it('treats units as case-sensitive UCUM codes', () => {
    expect(evaluateLab(lab({ value: 150, unit: 'MG/DL' }), MALE).reason).toBe('unit-mismatch');
  });

  it('does not evaluate when the result or range unit is missing', () => {
    expect(evaluateLab(lab({ value: 150, unit: null }), MALE).reason).toBe('unit-mismatch');
    const unitlessRange = lab({
      value: 150,
      referenceRanges: [
        { low: 1, high: 2, unit: null, text: null, source: 'observation', appliesTo: null },
      ],
    });
    expect(evaluateLab(unitlessRange, MALE).reason).toBe('unit-mismatch');
  });

  it('prefers the machine unit code over display text', () => {
    const result = lab({ value: 150 });
    result.quantity = {
      value: 150,
      unit: 'milligrams per deciliter',
      unitCode: 'mg/dL',
      comparator: null,
    };
    expect(evaluateLab(result, MALE).flag).toBe('high');
  });
});

describe('evaluateLab range selection', () => {
  it("uses the Observation's own range over the illustrative one", () => {
    const own = lab({
      value: 105,
      referenceRanges: [
        { low: 60, high: 110, unit: 'mg/dL', text: null, source: 'observation', appliesTo: null },
      ],
    });
    expect(evaluateLab(own, MALE)).toMatchObject({
      flag: 'normal',
      range: { source: 'observation', high: 110 },
    });
  });

  it('falls back to illustrative when the Observation range is text-only', () => {
    const textOnly = lab({
      value: 105,
      referenceRanges: [
        {
          low: null,
          high: null,
          unit: null,
          text: 'see lab',
          source: 'observation',
          appliesTo: null,
        },
      ],
    });
    expect(evaluateLab(textOnly, MALE)).toMatchObject({
      flag: 'high',
      range: { source: 'illustrative', appliesTo: null },
    });
  });

  it('reports no-range for unknown codes and non-LOINC systems', () => {
    const unknown = lab({ concept: { display: 'X', system: 'http://loinc.org', code: '0000-0' } });
    expect(evaluateLab(unknown, MALE)).toEqual({
      flag: 'not-evaluated',
      reason: 'no-range',
      basis: null,
      range: null,
    });
    const otherSystem = lab({ concept: { display: 'X', system: 'http://local', code: '2345-7' } });
    expect(evaluateLab(otherSystem, MALE).reason).toBe('no-range');
    const uncoded = lab({ concept: { display: 'X', system: null, code: null } });
    expect(evaluateLab(uncoded, MALE).reason).toBe('no-range');
  });

  it('uses sex-specific ranges and refuses to guess for other/unknown sex', () => {
    const hemoglobin = { display: 'Hemoglobin', system: 'http://loinc.org', code: '718-7' };
    const result = lab({ concept: hemoglobin, value: 12.5, unit: 'g/dL' });
    expect(evaluateLab(result, MALE).flag).toBe('low');
    expect(evaluateLab(result, FEMALE).flag).toBe('normal');
    expect(evaluateLab(result, person('unknown')).reason).toBe('no-range');
    expect(evaluateLab(result, person('other')).reason).toBe('no-range');
  });
});

describe("evaluateLab with the lab's own interpretation", () => {
  const unknownTest = { display: 'X', system: 'http://loinc.org', code: '0000-0' };

  it('uses a reported flag only when no safe comparison is possible, and says so', () => {
    expect(evaluateLab(lab({ concept: unknownTest, reportedFlag: 'high' }), MALE)).toEqual({
      flag: 'high',
      reason: null,
      basis: 'reported',
      range: null,
    });
    expect(
      evaluateLab(lab({ quantity: null, valueText: 'Positive', reportedFlag: 'low' }), MALE),
    ).toMatchObject({ flag: 'low', basis: 'reported' });
  });

  it('prefers its own range comparison over the reported flag', () => {
    expect(evaluateLab(lab({ value: 85, reportedFlag: 'high' }), MALE)).toMatchObject({
      flag: 'normal',
      basis: 'range',
    });
  });
});

describe('evaluateLab with population-restricted lab ranges', () => {
  const adultMaleRange = {
    low: 70,
    high: 110,
    unit: 'mg/dL',
    text: null,
    source: 'observation' as const,
    appliesTo: { sex: 'male' as const, ageYears: { low: 18, high: 120 } },
  };
  const result = (effective: string) =>
    lab({ value: 105, effective, referenceRanges: [adultMaleRange] });

  it("uses the lab's range when the patient fits it on the result date", () => {
    expect(evaluateLab(result('2024-01-01'), MALE)).toMatchObject({
      flag: 'normal',
      range: { source: 'observation', high: 110 },
    });
  });

  it('falls back to the illustrative range when the patient does not fit', () => {
    expect(evaluateLab(result('2024-01-01'), FEMALE)).toMatchObject({
      flag: 'high',
      range: { source: 'illustrative' },
    });
    // Born 15 Jun 1980: 17 the day before the 18th birthday, 18 on it.
    expect(evaluateLab(result('1998-06-14'), MALE).range?.source).toBe('illustrative');
    expect(evaluateLab(result('1998-06-15'), MALE).range?.source).toBe('observation');
    expect(
      evaluateLab(result('2024-01-01'), { gender: 'male', birthDate: null }).range?.source,
    ).toBe('illustrative');
    // Glucose's illustrative range is not sex-specific, so it still applies.
    expect(evaluateLab(result('2024-01-01'), person('unknown')).range?.source).toBe('illustrative');
  });
});

describe('evaluateLab non-numeric results', () => {
  it('does not evaluate coded/text results or qualified values', () => {
    const coded = lab({ quantity: null, valueText: 'Negative' });
    expect(evaluateLab(coded, MALE).reason).toBe('non-numeric');
    const qualified = lab({});
    qualified.quantity = { value: 5, unit: 'mg/dL', unitCode: 'mg/dL', comparator: '<' };
    expect(evaluateLab(qualified, MALE).reason).toBe('non-numeric');
  });
});

describe('illustrative range table', () => {
  it('covers the six required analytes with a unit and source on every entry', () => {
    for (const code of ['2345-7', '4548-4', '2093-3', '18262-6', '718-7', '2160-0']) {
      expect(findIllustrativeRange(code, 'female'), code).not.toBeNull();
    }
    for (const range of ILLUSTRATIVE_RANGES) {
      expect(range.unit.length).toBeGreaterThan(0);
      expect(range.source.length).toBeGreaterThan(0);
      expect(range.low !== null || range.high !== null).toBe(true);
      if (range.low !== null && range.high !== null) expect(range.low).toBeLessThan(range.high);
    }
  });

  it('has no duplicate code/sex pairs', () => {
    const keys = ILLUSTRATIVE_RANGES.map((range) => `${range.loinc}|${range.sex ?? 'all'}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('resolveReferenceRange returns null for an unrecognised test', () => {
    expect(
      resolveReferenceRange(lab({ concept: { display: 'X', system: null, code: '9' } }), MALE),
    ).toBeNull();
  });
});
