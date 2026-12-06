import { describe, expect, it } from 'vitest';
import { labDisplayNames, shortLabName } from '../src/domain/labNames';
import { labTestKey } from '../src/domain/labs';
import type { LabResult } from '../src/domain/types';

const lab = (code: string, display: string): LabResult => ({
  id: code,
  concept: { display, system: 'http://loinc.org', code },
  effective: null,
  quantity: null,
  valueText: null,
  referenceRanges: [],
  reportedFlag: null,
});

describe('shortLabName', () => {
  it('drops the LOINC property, specimen and method parts', () => {
    expect(
      shortLabName('Cholesterol in LDL [Mass/volume] in Serum or Plasma by Direct assay'),
    ).toBe('Cholesterol in LDL');
    expect(shortLabName('Leukocytes [#/volume] in Blood by Automated count')).toBe('Leukocytes');
    expect(
      shortLabName(
        'Glomerular filtration rate [Volume Rate/Area] in Serum or Plasma by Creatinine-based formula (MDRD)/1.73 sq M',
      ),
    ).toBe('Glomerular filtration rate');
    expect(shortLabName('Hemoglobin A1c/Hemoglobin.total in Blood')).toBe(
      'Hemoglobin A1c/Hemoglobin.total',
    );
    expect(shortLabName('MCV [Entitic mean volume] in Red Blood Cells by Automated count')).toBe(
      'MCV',
    );
    expect(shortLabName('Body temperature by Oral route')).toBe('Body temperature');
  });

  it('leaves plain names alone and never returns an empty name', () => {
    expect(shortLabName('Glucosa')).toBe('Glucosa');
    expect(shortLabName(' [Mass/volume]')).toBe(' [Mass/volume]');
  });
});

describe('labDisplayNames', () => {
  it('keeps the specimen when two tests in one record would share a name', () => {
    const serum = lab('2345-7', 'Glucose [Mass/volume] in Serum or Plasma');
    const blood = lab('2339-0', 'Glucose [Mass/volume] in Blood');
    const hemoglobin = lab('718-7', 'Hemoglobin [Mass/volume] in Blood');
    const names = labDisplayNames([serum, blood, hemoglobin, serum]);
    expect(names.get(labTestKey(serum))).toBe('Glucose (serum or plasma)');
    expect(names.get(labTestKey(blood))).toBe('Glucose (blood)');
    expect(names.get(labTestKey(hemoglobin))).toBe('Hemoglobin');
  });

  it('falls back to the full name when the short names still collide', () => {
    const first = lab('1', 'Sodium [Moles/volume] in Blood');
    const second = lab('2', 'Sodium [Mass/volume] in Blood');
    const names = labDisplayNames([first, second]);
    expect(names.get(labTestKey(first))).toBe('Sodium [Moles/volume] in Blood');
    expect(names.get(labTestKey(second))).toBe('Sodium [Mass/volume] in Blood');
  });
});
