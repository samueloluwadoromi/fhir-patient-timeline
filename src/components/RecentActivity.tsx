import { useMemo } from 'react';
import { Link } from 'react-router';
import { recordTabPath } from '../config/routes';
import type { DataSourceId } from '../data/source';
import { buildTimeline } from '../domain/timeline';
import type { PatientRecord } from '../domain/types';
import { EmptyState } from './StatusMessages';
import { TimelineEventItem } from './Timeline';

/** How many of the newest events the Overview shows before "See full timeline". */
export const RECENT_EVENT_COUNT = 5;

export function RecentActivity({
  record,
  sourceId,
}: {
  record: PatientRecord;
  sourceId: DataSourceId;
}) {
  const recent = useMemo(() => buildTimeline(record).slice(0, RECENT_EVENT_COUNT), [record]);
  return (
    <section aria-labelledby="recent-heading" className="panel">
      <h2 id="recent-heading">Recent activity</h2>
      {recent.length === 0 ? (
        <EmptyState>No dated events recorded.</EmptyState>
      ) : (
        <ol className="timeline timeline-compact">
          {recent.map((event) => (
            <TimelineEventItem key={event.id} event={event} showLabResults={false} />
          ))}
        </ol>
      )}
      <p className="section-link">
        <Link to={recordTabPath(sourceId, record.patient.id, 'timeline')}>See full timeline</Link>
      </p>
    </section>
  );
}
