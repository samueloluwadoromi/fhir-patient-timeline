import { useMemo } from 'react';
import { Link } from 'react-router';
import { recordTabPath, trendSearch } from '../config/routes';
import type { DataSourceId } from '../data/source';
import { formatFhirDate, formatLabValue } from '../domain/format';
import { labDisplayNames, shortLabName } from '../domain/labNames';
import { labTestKey } from '../domain/labs';
import type { RecordSummary } from '../domain/summary';
import { buildLabTrends } from '../domain/trends';
import type { PatientRecord } from '../domain/types';
import { FlagBadge } from './FlagBadge';
import { Sparkline } from './Sparkline';
import { EmptyState } from './StatusMessages';

/** Latest results outside their range, each with its recent trend: the record's headline. */
export function NeedsAttention({
  record,
  summary,
  sourceId,
}: {
  record: PatientRecord;
  summary: RecordSummary;
  sourceId: DataSourceId;
}) {
  const names = useMemo(() => labDisplayNames(record.labs), [record.labs]);
  const trends = useMemo(
    () => new Map(buildLabTrends(record.labs, record.patient).map((trend) => [trend.key, trend])),
    [record.labs, record.patient],
  );

  return (
    <section aria-labelledby="attention-heading" className="panel attention-panel">
      <h2 id="attention-heading">Needs attention</h2>
      {summary.outOfRange.length === 0 ? (
        <EmptyState>
          No latest results are out of range ({summary.latestLabCount} checked).
        </EmptyState>
      ) : (
        <ul className="attention-list">
          {summary.outOfRange.map(({ lab, evaluation }) => {
            const key = labTestKey(lab);
            const name = names.get(key) ?? shortLabName(lab.concept.display);
            const candidate = trends.get(key);
            // Only a trend that ends at this result describes it (the chart skips undated,
            // non-numeric and other-unit results).
            const trend = candidate?.points.at(-1)?.id === lab.id ? candidate : undefined;
            const resultCount = record.labs.filter((other) => labTestKey(other) === key).length;
            return (
              <li key={lab.id} className="attention-item">
                <div className="attention-name">
                  <span className="item-name" title={lab.concept.display}>
                    {name}
                  </span>
                  <span className="item-meta">{formatFhirDate(lab.effective)}</span>
                </div>
                <span className="attention-value numeric">
                  {formatLabValue(lab, evaluation.range)}
                </span>
                <span className="attention-flag">
                  <FlagBadge result={evaluation} />
                </span>
                {trend ? (
                  <>
                    <Sparkline
                      points={trend.points}
                      range={trend.range}
                      label={`${name} trend: ${trend.points.length} results`}
                    />
                    <Link
                      className="attention-link"
                      to={recordTabPath(sourceId, record.patient.id, 'trends', trendSearch(key))}
                    >
                      View trend <span className="visually-hidden">for {name}</span>
                    </Link>
                  </>
                ) : (
                  <span className="item-meta attention-link">
                    {resultCount === 1 ? 'Only one result' : 'Too few comparable results to chart'}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
