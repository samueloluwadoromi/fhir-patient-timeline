import { Component, lazy, Suspense, useId, useMemo, useState, type ReactNode } from 'react';
import { labDisplayNames, shortLabName } from '../domain/labNames';
import { formatFhirDate, formatReferenceRange } from '../domain/format';
import {
  buildLabTrends,
  defaultTrendKey,
  describeTrend,
  formatTrendValue,
  MIN_TREND_POINTS,
} from '../domain/trends';
import type { LabResult, PatientContext } from '../domain/types';
import { FlagBadge } from './FlagBadge';
import { EmptyState, LoadingState } from './StatusMessages';

const LabTrendChart = lazy(() => import('./LabTrendChart'));

/** If the chart's code cannot load (offline, stale deploy), the table still works. */
class ChartLoadBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return (
        <p role="alert" className="status-message">
          The chart could not be loaded. Use “View as table” to see the same results.
        </p>
      );
    }
    return this.props.children;
  }
}

interface LabTrendsProps {
  labs: LabResult[];
  patient: PatientContext;
  /** The test to show; an unknown or missing key shows the default (see defaultTrendKey). */
  selectedKey: string | null;
  onSelect: (testKey: string) => void;
}

export function LabTrends({ labs, patient, selectedKey, onSelect }: LabTrendsProps) {
  const trends = useMemo(() => buildLabTrends(labs, patient), [labs, patient]);
  const names = useMemo(() => labDisplayNames(labs), [labs]);
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const selectId = useId();
  const viewId = useId();

  const trend =
    trends.find((candidate) => candidate.key === selectedKey) ??
    trends.find((candidate) => candidate.key === defaultTrendKey(trends));

  const trendName = trend ? (names.get(trend.key) ?? shortLabName(trend.concept.display)) : '';

  return (
    <section aria-labelledby="trends-heading" className="panel">
      <h2 id="trends-heading">Lab trend</h2>
      {!trend ? (
        <EmptyState>
          No lab test has {MIN_TREND_POINTS} or more numeric results to chart.
        </EmptyState>
      ) : (
        <>
          <div className="trend-controls">
            <div className="field">
              <label htmlFor={selectId}>Lab test</label>
              <select
                id={selectId}
                value={trend.key}
                onChange={(event) => onSelect(event.target.value)}
              >
                {trends.map((candidate) => (
                  <option key={candidate.key} value={candidate.key}>
                    {names.get(candidate.key) ?? shortLabName(candidate.concept.display)} (
                    {candidate.points.length} results)
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="secondary-button"
              aria-controls={viewId}
              onClick={() => setView(view === 'chart' ? 'table' : 'chart')}
            >
              {view === 'chart' ? 'View as table' : 'View as chart'}
            </button>
          </div>
          <p className="note">
            {trend.range
              ? `Shaded band: reference range ${formatReferenceRange(trend.range)}${trend.range.source === 'illustrative' ? ' (illustrative)' : ''}. ▲ high, ▼ low.`
              : 'No reference range available for this test, so no band is shown.'}
            {trend.excludedCount > 0 &&
              ` ${trend.excludedCount} result${trend.excludedCount === 1 ? '' : 's'} in a different unit ${trend.excludedCount === 1 ? 'is' : 'are'} not shown.`}
          </p>
          <div id={viewId}>
            {view === 'chart' ? (
              <figure className="trend-figure">
                <ChartLoadBoundary>
                  <Suspense fallback={<LoadingState label="Loading chart…" />}>
                    <LabTrendChart trend={trend} />
                  </Suspense>
                </ChartLoadBoundary>
                <figcaption className="note">{describeTrend(trend)}</figcaption>
              </figure>
            ) : (
              <div
                className="table-scroll"
                role="region"
                aria-label={`${trendName} results table, scrollable`}
                tabIndex={0}
              >
                <table className="data-table">
                  <caption className="visually-hidden">{trendName} results, oldest first</caption>
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Result</th>
                      <th scope="col">Flag</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trend.points.map((point) => (
                      <tr key={point.id}>
                        <th scope="row" className="nowrap">
                          {formatFhirDate(point.effective)}
                        </th>
                        <td className="numeric">{formatTrendValue(trend, point.value)}</td>
                        <td className="flag-cell">
                          <FlagBadge result={point.evaluation} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
