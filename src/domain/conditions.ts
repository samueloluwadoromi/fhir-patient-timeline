import type { CodedConcept } from './types';

export type ConditionGroup = 'diagnosis' | 'finding';

/** Literal labels: grouping follows the code's own semantic tag, not a clinical judgment. */
export const CONDITION_GROUP_LABELS: Record<ConditionGroup, string> = {
  diagnosis: 'Diagnoses (disorders)',
  finding: 'Findings and situations',
};

const FINDING_TAGS = new Set(['finding', 'situation']);

/**
 * SNOMED CT names end in a semantic tag: "Stress (finding)", "Hyperlipidemia (disorder)".
 * Findings and situations form one group; every other tag, and a name with no tag (common
 * in live data), counts as a diagnosis so nothing clinical is ever moved out of sight.
 */
export function conditionGroup(concept: CodedConcept): ConditionGroup {
  const tag = /\(([^)]+)\)\s*$/.exec(concept.display)?.[1]?.trim().toLowerCase();
  return tag && FINDING_TAGS.has(tag) ? 'finding' : 'diagnosis';
}
