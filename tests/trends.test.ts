import { describe, expect, it } from 'vitest';
import {
  buildLabTrends,
  defaultTrendKey,
  describeTrend,
  formatTrendValue,
  timeTicks,
  yTicks,
} from '../src/domain/trends';
import { formatMonthYear } from '../src/domain/format';
import type { LabResult, PatientContext } from '../src/domain/types';

const FEMALE: PatientContext = { gender: 'female', birthDate: '1970-01-01' };

function lab(
  id: string,
  code: string,
  value: number,
  effective: string | null,
  unitCode: string | null = 'mg/dL',
  comparator: string | null = null,
): LabResult {
  return {
    id,
    concept: { display: `Test ${code}`, system: 'http://loinc.org', code },
    effective,
    quantity: { value, unit: unitCode, unitCode, comparator },
    valueText: null,
    referenceRanges: [],
    reportedFlag: null,
  };
}

// Newest first, as buildPatientRecord returns labs.
const LABS: LabResult[] = [
  lab('g3', '2345-7', 130, '2024-03-01'),
  lab('e2', '33914-3', 55, '2024-03-01', 'mL/min/{1.73_m2}'),
  lab('g2', '2345-7', 85, '2023-03-01'),
  lab('e1', '33914-3', 70, '2023-03-01', 'mL/min'),
  lab('e0', '33914-3', 75, '2022-03-01', 'mL/min/{1.73_m2}'),
  lab('g1', '2345-7', 60, '2022-03-01'),
  lab('q1', '9999-9', 5, '2022-03-01', 'mg/dL', '<'),
  lab('q2', '9999-9', 6, '2023-03-01'),
  lab('n1', '1111-1', 1, null),
  lab('n2', '1111-1', 2, '2023-01-01'),
];

describe('buildLabTrends', () => {
  const trends = buildLabTrends(LABS, FEMALE);

  it('keeps tests with two or more plain, dated numeric results, oldest point first', () => {
    expect(trends.map((trend) => trend.concept.code)).toEqual(['2345-7', '33914-3']);
    const glucose = trends[0];
    expect(glucose.points.map((point) => [point.value, point.evaluation.flag])).toEqual([
      [60, 'low'],
      [85, 'normal'],
      [130, 'high'],
    ]);
    expect(glucose.range).toMatchObject({ low: 70, high: 99, source: 'illustrative' });
    expect(glucose.excludedCount).toBe(0);
  });

  it('never mixes units: other-unit results are counted, not plotted', () => {
    const egfr = trends[1];
    expect(egfr.unit).toBe('mL/min/{1.73_m2}');
    expect(egfr.points.map((point) => point.value)).toEqual([75, 55]);
    expect(egfr.excludedCount).toBe(1);
  });

  it('draws no band when the range is in another unit', () => {
    const [egfr] = buildLabTrends(
      [
        lab('a', '33914-3', 50, '2024-01-01', 'mL/min'),
        lab('b', '33914-3', 70, '2023-01-01', 'mL/min'),
      ],
      FEMALE,
    );
    expect(egfr.range).toBeNull();
    expect(egfr.points.every((point) => point.evaluation.reason === 'unit-mismatch')).toBe(true);
  });

  it('defaults to a test whose latest result is out of range', () => {
    expect(defaultTrendKey(trends)).toBe('http://loinc.org|2345-7');
    expect(defaultTrendKey([])).toBeNull();
    const normalOnly = buildLabTrends(
      [
        lab('a', '9999-9', 1, '2024-01-01'),
        lab('b', '2345-7', 80, '2024-01-01'),
        lab('c', '2345-7', 90, '2023-01-01'),
        lab('d', '9999-9', 2, '2023-01-01'),
      ],
      FEMALE,
    );
    expect(defaultTrendKey(normalOnly)).toBe('http://loinc.org|2345-7');
  });

  it('describes the chart in words', () => {
    expect(describeTrend(trends[0])).toBe(
      'Test 2345-7: 3 results from 1 Mar 2022 to 1 Mar 2024, ranging 60 mg/dL to 130 mg/dL. Latest 130 mg/dL (High).',
    );
    expect(formatTrendValue(trends[0], 99.004)).toBe('99.004 mg/dL');
  });
});

describe('yTicks', () => {
  const trendWith = (values: number[], low: number | null, high: number | null) => {
    const [trend] = buildLabTrends(
      values.map((value, index) => lab(`v${index}`, '2345-7', value, `20${10 + index}-01-01`)),
      FEMALE,
    );
    return {
      ...trend,
      range: low === null && high === null ? null : { ...trend.range!, low, high },
    };
  };

  it('uses round steps and covers every value and bound', () => {
    expect(yTicks(trendWith([202.5, 238.9], null, 199))).toEqual([190, 200, 210, 220, 230, 240]);
    expect(yTicks(trendWith([5.1, 5.9], 4, 5.6))).toEqual([3.5, 4, 4.5, 5, 5.5, 6]);
  });

  it('never goes below zero for non-negative values, and handles a flat series', () => {
    // Zero is a value here, so padding would want a -10 tick.
    expect(yTicks(trendWith([0, 40], null, null))).toEqual([0, 10, 20, 30, 40, 50]);
    expect(yTicks(trendWith([-3, 2], null, null))[0]).toBeLessThan(-3);
    const flat = yTicks(trendWith([100, 100], null, null));
    expect(flat[0]).toBeLessThan(100);
    expect(flat.at(-1)).toBeGreaterThan(100);
  });
});

describe('timeTicks', () => {
  const trendOver = (dates: string[]) =>
    buildLabTrends(
      dates.map((date, index) => lab(`t${index}`, '2345-7', 80, date)).reverse(),
      FEMALE,
    )[0];

  it.each([
    [['2026-05-30', '2026-07-12', '2026-11-28'], 'Jul 2026,Sep 2026,Nov 2026'],
    [['2026-01-15', '2026-03-01', '2026-04-20'], 'Feb 2026,Mar 2026,Apr 2026'],
    [['2010-03-01', '2024-06-01'], '2013,2016,2019,2022'],
  ])('puts one tick per label on a month boundary inside %j', (dates, expected) => {
    const trend = trendOver(dates);
    const ticks = timeTicks(trend);
    const labels = ticks.map(formatMonthYear);
    expect(new Set(labels).size).toBe(labels.length);
    expect(
      ticks.every((tick) => tick >= trend.points[0].time && tick <= trend.points.at(-1)!.time),
    ).toBe(true);
    expect(ticks.length).toBeLessThanOrEqual(7);
    const shown = expected.includes(' ') ? labels : labels.map((label) => label.slice(-4));
    expect(shown.join(',')).toBe(expected);
  });

  it('labels the first point when every result is in one month', () => {
    const trend = trendOver(['2026-03-02', '2026-03-20']);
    expect(timeTicks(trend)).toEqual([trend.points[0].time]);
  });
});
