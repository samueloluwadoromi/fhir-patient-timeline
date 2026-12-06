import { evaluateLab, type LabFlag, type LabFlagResult } from '../clinical/flags';
import { latestResultPerTest } from './labs';
import { buildTimeline } from './timeline';
import type { LabResult, PatientRecord } from './types';

export interface FlaggedLab {
  lab: LabResult;
  evaluation: LabFlagResult;
}

/** The figures the record's summary cards and Overview lead with. */
export interface RecordSummary {
  activeConditionCount: number;
  activeMedicationCount: number;
  /** Tests with at least one result: one latest result each. */
  latestLabCount: number;
  /** Latest results flagged high or low: high first, then by name. */
  outOfRange: FlaggedLab[];
  /** Date of the newest timeline event, or null when nothing is dated. */
  latestActivity: string | null;
}

const OUT_OF_RANGE_ORDER: Partial<Record<LabFlag, number>> = { high: 0, low: 1 };

export function summarizeRecord(record: PatientRecord): RecordSummary {
  const latest = latestResultPerTest(record.labs);
  const outOfRange = latest
    .map((lab) => ({ lab, evaluation: evaluateLab(lab, record.patient) }))
    .filter(({ evaluation }) => OUT_OF_RANGE_ORDER[evaluation.flag] !== undefined)
    .sort(
      (a, b) =>
        (OUT_OF_RANGE_ORDER[a.evaluation.flag] ?? 0) -
          (OUT_OF_RANGE_ORDER[b.evaluation.flag] ?? 0) ||
        a.lab.concept.display.localeCompare(b.lab.concept.display),
    );
  return {
    activeConditionCount: record.conditions.filter((condition) => condition.isActive).length,
    activeMedicationCount: record.medications.filter((medication) => medication.status === 'active')
      .length,
    latestLabCount: latest.length,
    outOfRange,
    latestActivity: buildTimeline(record)[0]?.date ?? null,
  };
}
