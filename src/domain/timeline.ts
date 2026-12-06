import { evaluateLab, type LabFlagResult } from '../clinical/flags';
import { compareNewestFirst } from './dates';
import { formatFhirDate, formatLabValue } from './format';
import type { PatientRecord } from './types';

export type TimelineKind = 'condition' | 'medication' | 'lab';

/** Display order of the type filter; also the single list of kinds. */
export const TIMELINE_KINDS: TimelineKind[] = ['condition', 'medication', 'lab'];

export const TIMELINE_KIND_LABELS: Record<TimelineKind, string> = {
  condition: 'Conditions',
  medication: 'Medications',
  lab: 'Lab results',
};

export interface TimelineLabEntry {
  id: string;
  name: string;
  value: string;
  evaluation: LabFlagResult;
}

export interface TimelineEvent {
  id: string;
  kind: TimelineKind;
  /** FHIR date or dateTime; null sorts last and shows as "Unknown date". */
  date: string | null;
  title: string;
  summary: string | null;
  /** Results drawn that day; empty for non-lab events. */
  labs: TimelineLabEntry[];
}

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}/;

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/**
 * Flattens a record into dated events, newest first. Lab results are grouped per calendar
 * day (as recorded, no time-zone shift): one visit's panel is one event, not thirty.
 * Medication end events appear only when the source states an end date — never inferred.
 */
export function buildTimeline(record: PatientRecord): TimelineEvent[] {
  const events: TimelineEvent[] = [];

  for (const condition of record.conditions) {
    const name = condition.concept.display;
    events.push({
      id: `condition-onset-${condition.id}`,
      kind: 'condition',
      date: condition.onset ?? condition.recorded,
      title: `Diagnosed: ${name}`,
      summary: condition.onset === null && condition.recorded !== null ? 'Date recorded' : null,
      labs: [],
    });
    if (!condition.isActive && condition.abatement !== null) {
      events.push({
        id: `condition-resolved-${condition.id}`,
        kind: 'condition',
        date: condition.abatement,
        title: `Resolved: ${name}`,
        summary: null,
        labs: [],
      });
    }
  }

  for (const medication of record.medications) {
    const name = medication.concept.display;
    const notes: string[] = [];
    if (medication.requestCount > 1) {
      notes.push(
        `Prescribed ${plural(medication.requestCount, 'time')}, last on ${formatFhirDate(medication.lastPrescribedOn)}`,
      );
    }
    if (medication.status === 'stopped' && medication.endedOn === null) {
      notes.push('Now stopped; end date not recorded');
    }
    events.push({
      id: `medication-start-${medication.id}`,
      kind: 'medication',
      date: medication.startedOn,
      title: `Started: ${name}`,
      summary: notes.length > 0 ? notes.join('. ') : null,
      labs: [],
    });
    if (medication.endedOn !== null) {
      events.push({
        id: `medication-end-${medication.id}`,
        kind: 'medication',
        date: medication.endedOn,
        title: `Stopped: ${name}`,
        summary: null,
        labs: [],
      });
    }
  }

  const labsByDay = new Map<string, TimelineLabEntry[]>();
  for (const lab of record.labs) {
    const day = DAY_PATTERN.exec(lab.effective ?? '')?.[0] ?? '';
    const evaluation = evaluateLab(lab, record.patient);
    const entries = labsByDay.get(day) ?? [];
    entries.push({
      id: lab.id,
      name: lab.concept.display,
      value: formatLabValue(lab, evaluation.range),
      evaluation,
    });
    labsByDay.set(day, entries);
  }
  for (const [day, labs] of labsByDay) {
    labs.sort((a, b) => a.name.localeCompare(b.name));
    const outOfRange = labs.filter(
      ({ evaluation }) => evaluation.flag === 'high' || evaluation.flag === 'low',
    ).length;
    events.push({
      id: `lab-day-${day || 'undated'}`,
      kind: 'lab',
      date: day || null,
      title: `Lab results: ${plural(labs.length, 'test')}`,
      summary: outOfRange > 0 ? `${outOfRange} out of range` : null,
      labs,
    });
  }

  // Stable sort keeps same-day events in insertion order: conditions, medications, labs.
  return events.sort((a, b) => compareNewestFirst(a.date, b.date));
}
