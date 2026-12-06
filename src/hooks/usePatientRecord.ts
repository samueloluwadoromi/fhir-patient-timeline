import { useOutletContext } from 'react-router';
import type { RecordSummary } from '../domain/summary';
import type { TimelineEvent } from '../domain/timeline';
import type { PatientRecord } from '../domain/types';

/**
 * What PatientLayout hands every record section: the record, loaded once, and what it
 * derives from it once (summary, timeline), so no section rebuilds them.
 */
export interface RecordContext {
  record: PatientRecord;
  summary: RecordSummary;
  timeline: TimelineEvent[];
}

/** The record PatientLayout loaded once; every record section reads it from here. */
export function usePatientRecord(): PatientRecord {
  return useOutletContext<RecordContext>().record;
}

/** The summary PatientLayout already worked out for its cards, so sections never redo it. */
export function useRecordSummary(): RecordSummary {
  return useOutletContext<RecordContext>().summary;
}

/** The record's events, newest first, built once by PatientLayout. */
export function useRecordTimeline(): TimelineEvent[] {
  return useOutletContext<RecordContext>().timeline;
}
