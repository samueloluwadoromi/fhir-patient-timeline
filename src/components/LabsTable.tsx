import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  evaluateLab,
  FLAG_LABELS,
  NOT_EVALUATED_REASON_LABELS,
  type LabFlag,
  type NotEvaluatedReason,
} from '../clinical/flags';
import { formatFhirDate, formatLabValue, formatReferenceRange } from '../domain/format';
import { labDisplayNames, shortLabName } from '../domain/labNames';
import { labTestKey, latestResultPerTest } from '../domain/labs';
import type { LabResult, PatientContext } from '../domain/types';
import type { FlaggedLab } from '../domain/summary';
import { FlagBadge } from './FlagBadge';
import { EmptyState } from './StatusMessages';

type LabGroup = 'out-of-range' | 'in-range' | 'not-evaluated';

const GROUP_OF_FLAG: Record<LabFlag, LabGroup> = {
  high: 'out-of-range',
  low: 'out-of-range',
  normal: 'in-range',
  'not-evaluated': 'not-evaluated',
};

const GROUP_TITLES: Record<LabGroup, string> = {
  'out-of-range': 'Out of range',
  'in-range': 'In range',
  'not-evaluated': "Can't be checked",
};

const SUMMARY_FLAGS: LabFlag[] = ['high', 'low', 'normal', 'not-evaluated'];
const REASON_ORDER = Object.keys(NOT_EVALUATED_REASON_LABELS) as NotEvaluatedReason[];

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

interface Row extends FlaggedLab {
  key: string;
  name: string;
}

interface LabsTableProps {
  labs: LabResult[];
  patient: PatientContext;
  /** Where a test's trend lives, or null when it has too few results to chart. */
  trendHref?: (testKey: string) => string | null;
}

/**
 * Latest result per test in three groups: out of range first, then in range, then the
 * results that cannot be compared with a range, folded away with their reasons stated once.
 */
export function LabsTable({ labs, patient, trendHref }: LabsTableProps) {
  const [outOfRangeOnly, setOutOfRangeOnly] = useState(false);
  const filterId = useId();
  const rows = useMemo(() => {
    const names = labDisplayNames(labs);
    return latestResultPerTest(labs)
      .map((lab): Row => {
        const key = labTestKey(lab);
        const name = names.get(key) ?? shortLabName(lab.concept.display);
        return { lab, evaluation: evaluateLab(lab, patient), key, name };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [labs, patient]);
  const inGroup = (group: LabGroup) =>
    rows.filter((row) => GROUP_OF_FLAG[row.evaluation.flag] === group);
  const outOfRange = inGroup('out-of-range');
  const counts = SUMMARY_FLAGS.map((flag) => ({
    flag,
    count: rows.filter((row) => row.evaluation.flag === flag).length,
  })).filter(({ count }) => count > 0);

  return (
    <section aria-labelledby="labs-heading" className="panel">
      <h2 id="labs-heading">Latest lab results</h2>
      {rows.length === 0 ? (
        <EmptyState>No lab results recorded.</EmptyState>
      ) : (
        <>
          <p className="lab-summary">
            {plural(rows.length, 'test')}:{' '}
            {counts
              .map(({ flag, count }) => `${count} ${FLAG_LABELS[flag].toLowerCase()}`)
              .join(', ')}
          </p>
          <div className="filter-row">
            <input
              id={filterId}
              type="checkbox"
              checked={outOfRangeOnly}
              onChange={(event) => setOutOfRangeOnly(event.target.checked)}
            />
            <label htmlFor={filterId}>Show only out-of-range results (high or low)</label>
          </div>
          <p className="note">
            Ranges marked <strong>illustrative</strong> are simplified adult reference values used
            when a result carries no range of its own. They are not for clinical use.
          </p>
          {outOfRangeOnly && outOfRange.length === 0 ? (
            <EmptyState>
              No results are out of range. Clear the filter to see all {plural(rows.length, 'test')}
              .
            </EmptyState>
          ) : (
            <>
              <RowGroup group="out-of-range" rows={outOfRange} trendHref={trendHref} />
              {!outOfRangeOnly && (
                <>
                  <RowGroup group="in-range" rows={inGroup('in-range')} trendHref={trendHref} />
                  <NotEvaluatedGroup rows={inGroup('not-evaluated')} trendHref={trendHref} />
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

function RowGroup({
  group,
  rows,
  trendHref,
}: {
  group: LabGroup;
  rows: Row[];
  trendHref: LabsTableProps['trendHref'];
}) {
  const headingId = useId();
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="lab-group">
      <h3 id={headingId}>
        {GROUP_TITLES[group]} ({rows.length})
      </h3>
      <ResultsTable group={group} rows={rows} trendHref={trendHref} />
    </section>
  );
}

function NotEvaluatedGroup({
  rows,
  trendHref,
}: {
  rows: Row[];
  trendHref: LabsTableProps['trendHref'];
}) {
  const headingId = useId();
  if (rows.length === 0) return null;
  const reasons = REASON_ORDER.map((reason) => ({
    reason,
    count: rows.filter((row) => row.evaluation.reason === reason).length,
  })).filter(({ count }) => count > 0);
  return (
    <section aria-labelledby={headingId} className="lab-group">
      <h3 id={headingId}>
        {GROUP_TITLES['not-evaluated']} ({rows.length})
      </h3>
      {/* The heading stays outside <summary>: inside it, it would lose its heading role. */}
      <details className="collapsible-group">
        <summary>Show {plural(rows.length, 'result')}</summary>
        <p className="note">
          These results have no range they can be safely compared with, so they are shown without a
          flag.
        </p>
        <ul aria-label="Why" className="reason-list">
          {reasons.map(({ reason, count }) => (
            <li key={reason}>
              {NOT_EVALUATED_REASON_LABELS[reason]}: {plural(count, 'test')}
            </li>
          ))}
        </ul>
        <ResultsTable group="not-evaluated" rows={rows} trendHref={trendHref} />
      </details>
    </section>
  );
}

function ResultsTable({
  group,
  rows,
  trendHref,
}: {
  group: LabGroup;
  rows: Row[];
  trendHref: LabsTableProps['trendHref'];
}) {
  const title = GROUP_TITLES[group];
  const isNotEvaluated = group === 'not-evaluated';
  return (
    /* Focusable so keyboard users can scroll the table on narrow screens. */
    <div
      className="table-scroll"
      role="region"
      aria-label={`${title} results table, scrollable`}
      tabIndex={0}
    >
      <table className="data-table labs-table">
        <caption className="visually-hidden">{title}: latest result for each lab test</caption>
        <thead>
          <tr>
            <th scope="col">Test</th>
            <th scope="col">Result</th>
            <th scope="col">Date</th>
            <th scope="col">Reference range</th>
            <th scope="col">{isNotEvaluated ? 'Reason' : 'Flag'}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ lab, evaluation, key, name }) => {
            const href = trendHref?.(key) ?? null;
            return (
              <tr key={lab.id}>
                <th scope="row">
                  {href ? (
                    <Link to={href} title={lab.concept.display}>
                      {name}
                    </Link>
                  ) : (
                    <span title={lab.concept.display}>{name}</span>
                  )}
                </th>
                {/* Only numbers stay on one line; long text results must be free to wrap. */}
                <td className={lab.quantity ? 'numeric' : undefined}>
                  {formatLabValue(lab, evaluation.range)}
                </td>
                <td className="nowrap">{formatFhirDate(lab.effective)}</td>
                <td>
                  {formatReferenceRange(evaluation.range)}
                  {evaluation.range?.source === 'illustrative' && (
                    <span className="range-source"> (illustrative)</span>
                  )}
                </td>
                <td className="flag-cell">
                  {isNotEvaluated ? (
                    <span className="item-meta">
                      {evaluation.reason ? NOT_EVALUATED_REASON_LABELS[evaluation.reason] : ''}
                    </span>
                  ) : (
                    <FlagBadge result={evaluation} />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
