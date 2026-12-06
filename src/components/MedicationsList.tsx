import { formatFhirDate } from '../domain/format';
import type { MedicationItem, MedicationStatus } from '../domain/types';
import { CodeDetails } from './CodeDetails';
import { EmptyState } from './StatusMessages';

const GROUPS: { status: MedicationStatus; heading: string; emptyText: string }[] = [
  { status: 'active', heading: 'Active', emptyText: 'No active medications.' },
  { status: 'stopped', heading: 'Stopped', emptyText: 'No stopped medications.' },
  { status: 'unknown', heading: 'Status unknown', emptyText: '' },
];

export function MedicationsList({ medications }: { medications: MedicationItem[] }) {
  return (
    <section aria-labelledby="medications-heading" className="panel">
      <h2 id="medications-heading">Medications</h2>
      {GROUPS.map(({ status, heading, emptyText }) => {
        const items = medications.filter((medication) => medication.status === status);
        // The "unknown" group only appears when a source actually has such medications.
        if (status === 'unknown' && items.length === 0) return null;
        return (
          <div className="item-group" key={status}>
            <h3>
              {heading} <span className="count">({items.length})</span>
            </h3>
            {items.length === 0 ? (
              <EmptyState>{emptyText}</EmptyState>
            ) : (
              <ul className="item-list">
                {items.map((medication) => (
                  <li key={medication.id}>
                    <span className="item-name">{medication.concept.display}</span>
                    <span className="item-meta">
                      Started {formatFhirDate(medication.startedOn)}
                      {medication.lastPrescribedOn !== medication.startedOn && (
                        <> · Last prescribed {formatFhirDate(medication.lastPrescribedOn)}</>
                      )}
                      {medication.endedOn && <> · Ended {formatFhirDate(medication.endedOn)}</>}
                      {medication.requestCount > 1 && (
                        <> · {medication.requestCount} prescriptions on file</>
                      )}
                    </span>
                    {medication.dosage && <span className="item-meta">{medication.dosage}</span>}
                    <CodeDetails concept={medication.concept} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </section>
  );
}
