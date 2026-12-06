import { describe, expect, it } from 'vitest';
import {
  formatFhirDate,
  formatLabValue,
  formatNumber,
  formatReferenceRange,
  formatUnit,
} from '../src/domain/format';
import { latestResultPerTest } from '../src/domain/labs';
import type { LabResult } from '../src/domain/types';

describe('formatFhirDate', () => {
  it('formats full, partial and timestamped dates without time-zone shifts', () => {
    expect(formatFhirDate('2026-12-05')).toBe('5 Dec 2026');
    expect(formatFhirDate('2010-05')).toBe('May 2010');
    expect(formatFhirDate('2010')).toBe('2010');
    // 23:30 at -05:00 is still 31 Dec locally; it must not roll into the next year.
    expect(formatFhirDate('2020-12-31T23:30:00-05:00')).toBe('31 Dec 2020');
  });

  it('handles missing and malformed values', () => {
    expect(formatFhirDate(null)).toBe('Unknown date');
    expect(formatFhirDate('garbage')).toBe('Unknown date');
    expect(formatFhirDate('2020-13-01')).toBe('Unknown date');
  });
});

const base: LabResult = {
  id: 'x',
  concept: { display: 'Glucose', system: 'http://loinc.org', code: '2345-7' },
  effective: null,
  quantity: { value: 5.5, unit: 'mg/dL', unitCode: 'mg/dL', comparator: null },
  valueText: null,
  referenceRanges: [],
  reportedFlag: null,
};

describe('formatLabValue / formatReferenceRange', () => {
  it('formats values with comparators, units, text or nothing', () => {
    expect(formatLabValue(base)).toBe('5.5 mg/dL');
    expect(
      formatLabValue({
        ...base,
        quantity: { value: 88.008, unit: 'mg/dL', unitCode: 'mg/dL', comparator: null },
      }),
    ).toBe('88.01 mg/dL');
    expect(
      formatLabValue({
        ...base,
        quantity: { value: 5, unit: null, unitCode: null, comparator: '<' },
      }),
    ).toBe('<5');
    expect(formatLabValue({ ...base, quantity: null, valueText: 'Negative' })).toBe('Negative');
    expect(formatLabValue({ ...base, quantity: null })).toBe('No value');
  });

  it('formats two-sided, one-sided, text-only and missing ranges', () => {
    const range = {
      low: 70,
      high: 99,
      unit: 'mg/dL',
      text: null,
      source: 'illustrative' as const,
      appliesTo: null,
    };
    expect(formatReferenceRange(range)).toBe('70–99 mg/dL');
    expect(formatReferenceRange({ ...range, low: null })).toBe('≤ 99 mg/dL');
    expect(formatReferenceRange({ ...range, high: null, unit: null })).toBe('≥ 70');
    expect(formatReferenceRange({ ...range, low: null, high: null, text: 'Negative' })).toBe(
      'Negative',
    );
    expect(formatReferenceRange(null)).toBe('None');
  });
});

describe('formatNumber', () => {
  it('rounds to two decimals without grouping', () => {
    expect(formatNumber(3.2879)).toBe('3.29');
    expect(formatNumber(1234.5)).toBe('1234.5');
    expect(formatNumber(7)).toBe('7');
  });

  it('keeps full precision when rounding would collide with a flagged bound', () => {
    expect(formatNumber(99.004, [70, 99])).toBe('99.004');
    expect(formatNumber(69.999, [70, 99])).toBe('69.999');
    expect(formatNumber(99, [70, 99])).toBe('99');
    expect(formatNumber(88.008, [70, 99])).toBe('88.01');
  });
});

describe('latestResultPerTest', () => {
  it('keeps the first (newest) result per code, grouping uncoded tests by name', () => {
    const uncoded = (id: string, display: string): LabResult => ({
      ...base,
      id,
      concept: { display, system: null, code: null },
    });
    const result = latestResultPerTest([
      { ...base, id: 'new' },
      { ...base, id: 'old' },
      uncoded('u1', 'Color'),
      uncoded('u2', 'color'),
    ]);
    expect(result.map((lab) => lab.id)).toEqual(['new', 'u1']);
  });
});

describe('formatUnit', () => {
  it('formats UCUM codes for reading', () => {
    expect(formatUnit('10*3/uL')).toBe('×10³/µL');
    expect(formatUnit('u[IU]/mL')).toBe('µIU/mL');
    expect(formatUnit('uU/mL')).toBe('µU/mL');
    expect(formatUnit('ueq/L')).toBe('µeq/L');
    // An annotation that is the whole unit on one side of "/" is kept (without braces).
    expect(formatUnit("{Ehrlich'U}/dL")).toBe("Ehrlich'U/dL");
    expect(formatUnit('{cells}/[HPF]')).toBe('cells/HPF');
    expect(formatUnit('{cells}/{HPF}')).toBe('cells/HPF');
    expect(formatUnit('10*6/uL')).toBe('×10⁶/µL');
    expect(formatUnit('mL/min/{1.73_m2}')).toBe('mL/min/1.73 m²');
    expect(formatUnit('{nominal}')).toBe('');
    expect(formatUnit('{INR}')).toBe('');
    expect(formatUnit('/[HPF]')).toBe('/HPF');
    expect(formatUnit('ng/uL')).toBe('ng/µL');
    expect(formatUnit('{cells}/uL')).toBe('cells/µL');
    expect(formatUnit('mg/dL')).toBe('mg/dL');
    expect(formatUnit('%')).toBe('%');
    expect(formatUnit(null)).toBe('');
  });

  it('uses readable units in values and ranges', () => {
    const withUnit = (unit: string, value: number): LabResult => ({
      ...base,
      quantity: { value, unit, unitCode: unit, comparator: null },
    });
    expect(formatLabValue(withUnit('10*3/uL', 5.29))).toBe('5.29 ×10³/µL');
    expect(formatLabValue(withUnit('{nominal}', 3))).toBe('3');
    expect(
      formatReferenceRange({
        low: 60,
        high: null,
        unit: 'mL/min/{1.73_m2}',
        text: null,
        source: 'illustrative',
        appliesTo: null,
      }),
    ).toBe('≥ 60 mL/min/1.73 m²');
  });
});
