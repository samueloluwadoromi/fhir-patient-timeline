import { useId } from 'react';
import { CONDITION_GROUP_LABELS, conditionGroup, type ConditionGroup } from '../domain/conditions';
import { compareNewestFirst } from '../domain/dates';
import { formatFhirDate } from '../domain/format';
import type { ConditionItem } from '../domain/types';
import { CodeDetails } from './CodeDetails';
import { EmptyState } from './StatusMessages';

function ConditionItems({
  conditions,
  emptyText,
}: {
  conditions: ConditionItem[];
  emptyText: string;
}) {
  return conditions.length === 0 ? (
    <EmptyState>{emptyText}</EmptyState>
  ) : (
    <ul className="item-list">
      {conditions.map((condition) => (
        <li key={condition.id}>
          <span className="item-name">{condition.concept.display}</span>
          <span className="item-meta">
            Onset {formatFhirDate(condition.onset)}
            {condition.abatement && <> · Resolved {formatFhirDate(condition.abatement)}</>}
            {!condition.isActive && !condition.abatement && condition.clinicalStatus && (
              <> · Status: {condition.clinicalStatus}</>
            )}
          </span>
          <CodeDetails concept={condition.concept} />
        </li>
      ))}
    </ul>
  );
}

function ConditionGroupSection({
  group,
  conditions,
}: {
  group: ConditionGroup;
  conditions: ConditionItem[];
}) {
  const headingId = useId();
  const active = conditions.filter((condition) => condition.isActive);
  const resolved = conditions.filter((condition) => !condition.isActive);
  return (
    <section aria-labelledby={headingId} className="condition-group">
      <h3 id={headingId}>{CONDITION_GROUP_LABELS[group]}</h3>
      <div className="item-group">
        <h4>
          Active <span className="count">({active.length})</span>
        </h4>
        <ConditionItems conditions={active} emptyText="None active." />
      </div>
      {/* Resolved history is collapsed by default so current problems stay in view. */}
      <div className="item-group">
        {/* The heading stays outside <summary>: inside it, it would lose its heading role. */}
        <h4>
          Resolved or inactive <span className="count">({resolved.length})</span>
        </h4>
        {resolved.length === 0 ? (
          <EmptyState>None resolved.</EmptyState>
        ) : (
          <details className="collapsible-group">
            <summary>Show {resolved.length}</summary>
            <ConditionItems conditions={resolved} emptyText="None resolved." />
          </details>
        )}
      </div>
    </section>
  );
}

const GROUP_ORDER: ConditionGroup[] = ['diagnosis', 'finding'];

/**
 * Conditions split by their code's own semantic tag (see conditionGroup), each split into
 * active and resolved. A group with nothing in it is left out.
 */
export function ConditionsList({ conditions }: { conditions: ConditionItem[] }) {
  const byOnset = [...conditions].sort((a, b) => compareNewestFirst(a.onset, b.onset));
  const groups = GROUP_ORDER.map((group) => ({
    group,
    items: byOnset.filter((condition) => conditionGroup(condition.concept) === group),
  })).filter(({ items }) => items.length > 0);
  return (
    <section aria-labelledby="conditions-heading" className="panel">
      <h2 id="conditions-heading">Conditions</h2>
      {groups.length === 0 ? (
        <EmptyState>No conditions recorded.</EmptyState>
      ) : (
        groups.map(({ group, items }) => (
          <ConditionGroupSection key={group} group={group} conditions={items} />
        ))
      )}
    </section>
  );
}
