import { describe, expect, it } from 'vitest';
import { CONDITION_GROUP_LABELS, conditionGroup } from '../src/domain/conditions';

const concept = (display: string) => ({ display, system: null, code: null });

describe('conditionGroup', () => {
  it('groups by the SNOMED semantic tag at the end of the name', () => {
    expect(conditionGroup(concept('Hyperlipidemia (disorder)'))).toBe('diagnosis');
    expect(conditionGroup(concept('Stress (finding)'))).toBe('finding');
    expect(conditionGroup(concept('Medication review due (situation)'))).toBe('finding');
    expect(conditionGroup(concept('Body mass index 30+ - obesity (finding)'))).toBe('finding');
    expect(conditionGroup(concept('Injury of knee (morphologic abnormality)'))).toBe('diagnosis');
    expect(conditionGroup(concept('Foo (Finding) '))).toBe('finding');
  });

  it('treats names without a tag (most live data) as diagnoses', () => {
    expect(conditionGroup(concept('Diabetes'))).toBe('diagnosis');
    expect(conditionGroup(concept('Finding of something'))).toBe('diagnosis');
  });

  it('labels the groups literally', () => {
    expect(CONDITION_GROUP_LABELS).toEqual({
      diagnosis: 'Diagnoses (disorders)',
      finding: 'Findings and situations',
    });
  });
});
