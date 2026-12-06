import { describe, expect, it } from 'vitest';
import { ageInYears, compareNewestFirst, parseFhirDate } from '../src/domain/dates';

describe('parseFhirDate', () => {
  it('parses full and partial FHIR dates; rejects junk', () => {
    expect(parseFhirDate('2010')).toBe(Date.UTC(2010, 0, 1));
    expect(parseFhirDate('2010-05-04T10:00:00Z')).toBe(Date.UTC(2010, 4, 4, 10));
    expect(parseFhirDate('not a date')).toBeNull();
    expect(parseFhirDate(null)).toBeNull();
    expect(parseFhirDate('')).toBeNull();
  });
});

describe('compareNewestFirst', () => {
  it('sorts newest first with undated entries last', () => {
    const dates = ['2019-01-01', null, '2021-06-01', 'junk', '2020-01-01'];
    expect([...dates].sort(compareNewestFirst)).toEqual([
      '2021-06-01',
      '2020-01-01',
      '2019-01-01',
      null,
      'junk',
    ]);
  });
});

describe('ageInYears', () => {
  const today = new Date(2026, 11, 5); // 5 Dec 2026, local time

  it('counts whole years, before and after the birthday', () => {
    expect(ageInYears('1960-12-05', today)).toBe(66);
    expect(ageInYears('1960-12-06', today)).toBe(65);
    expect(ageInYears('1960-01-31', today)).toBe(66);
  });

  it('handles partial dates and rejects unusable ones', () => {
    expect(ageInYears('1980', today)).toBe(46);
    expect(ageInYears('1980-12', today)).toBe(46);
    expect(ageInYears(null, today)).toBeNull();
    expect(ageInYears('05/12/1980', today)).toBeNull();
    expect(ageInYears('2030-01-01', today)).toBeNull();
  });
});

describe('ageInYears on a FHIR date', () => {
  it('uses the calendar day as written, whatever the offset', () => {
    expect(ageInYears('1980-06-15', '1998-06-14T23:59:00-12:00')).toBe(17);
    expect(ageInYears('1980-06-15', '1998-06-15T00:30:00+14:00')).toBe(18);
    expect(ageInYears('1980-06-15', '1998')).toBe(17);
    expect(ageInYears('1980-06-15', 'not a date')).toBeNull();
  });
});
