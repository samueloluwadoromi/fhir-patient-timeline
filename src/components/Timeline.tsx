import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { FLAG_LABELS } from '../clinical/flags';
import { formatFhirDate } from '../domain/format';
import {
  buildTimeline,
  TIMELINE_KIND_LABELS,
  TIMELINE_KINDS,
  type TimelineEvent,
  type TimelineKind,
} from '../domain/timeline';
import type { PatientRecord } from '../domain/types';
import { EmptyState } from './StatusMessages';

/** Events rendered per page; long records (hundreds of events) grow on request. */
export const TIMELINE_PAGE_SIZE = 25;

const KIND_ICONS: Record<TimelineKind, string> = { condition: '◆', medication: '●', lab: '■' };
const KIND_BADGES: Record<TimelineKind, string> = {
  condition: 'Condition',
  medication: 'Medication',
  lab: 'Labs',
};

/**
 * One event: date, type badge, title and summary, and (for lab days) the day's results
 * behind a "Show results" toggle unless `showLabResults` is false (the compact Overview).
 * Focusable (tabIndex -1) so "Show more" can move focus to the first new event.
 */
export function TimelineEventItem({
  event,
  showLabResults = true,
}: {
  event: TimelineEvent;
  showLabResults?: boolean;
}) {
  return (
    <li className={`timeline-item timeline-${event.kind}`} tabIndex={-1}>
      <time dateTime={event.date ?? undefined} className="timeline-date">
        {formatFhirDate(event.date)}
      </time>
      <span className="timeline-badge">
        <span aria-hidden="true">{KIND_ICONS[event.kind]}</span> {KIND_BADGES[event.kind]}
      </span>
      <p className="timeline-title">{event.title}</p>
      {event.summary && <p className="timeline-summary">{event.summary}</p>}
      {showLabResults && event.labs.length > 0 && (
        <details className="timeline-labs">
          <summary>
            Show results <span className="visually-hidden">for {event.title}</span>
          </summary>
          <ul>
            {event.labs.map((lab) => (
              <li key={lab.id}>
                {lab.name}: {lab.value}
                {(lab.evaluation.flag === 'high' || lab.evaluation.flag === 'low') && (
                  <strong className={`flag-text-${lab.evaluation.flag}`}>
                    {' '}
                    ({FLAG_LABELS[lab.evaluation.flag]})
                  </strong>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

export function Timeline({ record }: { record: PatientRecord }) {
  const events = useMemo(() => buildTimeline(record), [record]);
  const [shownKinds, setShownKinds] = useState<ReadonlySet<TimelineKind>>(
    () => new Set(TIMELINE_KINDS),
  );
  const [visibleCount, setVisibleCount] = useState(TIMELINE_PAGE_SIZE);
  // Index of the first item revealed by "Show more", so focus can move to it after render.
  const pendingFocusIndex = useRef<number | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const idPrefix = useId();

  const filtered = events.filter((event) => shownKinds.has(event.kind));
  const visible = filtered.slice(0, visibleCount);

  useEffect(() => {
    const index = pendingFocusIndex.current;
    if (index === null) return;
    pendingFocusIndex.current = null;
    listRef.current?.querySelectorAll<HTMLElement>(':scope > li')[index]?.focus();
  }, [visibleCount]);

  function toggleKind(kind: TimelineKind, shown: boolean) {
    setShownKinds((current) => {
      const next = new Set(current);
      if (shown) next.add(kind);
      else next.delete(kind);
      return next;
    });
    setVisibleCount(TIMELINE_PAGE_SIZE);
  }

  function showMore() {
    pendingFocusIndex.current = visible.length;
    setVisibleCount((count) => count + TIMELINE_PAGE_SIZE);
  }

  return (
    <section aria-labelledby="timeline-heading" className="panel">
      <h2 id="timeline-heading">Timeline</h2>
      {events.length === 0 ? (
        <EmptyState>No dated events recorded.</EmptyState>
      ) : (
        <>
          <fieldset className="kind-filter">
            <legend>Show event types</legend>
            {TIMELINE_KINDS.map((kind) => {
              const inputId = `${idPrefix}-${kind}`;
              const count = events.filter((event) => event.kind === kind).length;
              return (
                <div key={kind} className="filter-row">
                  <input
                    id={inputId}
                    type="checkbox"
                    checked={shownKinds.has(kind)}
                    onChange={(event) => toggleKind(kind, event.target.checked)}
                  />
                  <label htmlFor={inputId}>
                    {TIMELINE_KIND_LABELS[kind]} ({count})
                  </label>
                </div>
              );
            })}
          </fieldset>
          <p role="status" className="result-count">
            {filtered.length === 0
              ? 'No events match the selected types.'
              : `Showing ${visible.length} of ${filtered.length} events, newest first`}
          </p>
          {visible.length > 0 && (
            <ol ref={listRef} className="timeline">
              {visible.map((event) => (
                <TimelineEventItem key={event.id} event={event} />
              ))}
            </ol>
          )}
          {visible.length < filtered.length && (
            <button type="button" onClick={showMore}>
              Show {Math.min(TIMELINE_PAGE_SIZE, filtered.length - visible.length)} more events
            </button>
          )}
        </>
      )}
    </section>
  );
}
