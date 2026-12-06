import { Link } from 'react-router';
import { recordTabPath } from '../config/routes';
import type { DataSourceId } from '../data/source';
import { conditionGroup } from '../domain/conditions';
import { compareNewestFirst } from '../domain/dates';
import { formatFhirDate } from '../domain/format';
import type { PatientRecord } from '../domain/types';
import { EmptyState } from './StatusMessages';

/** Active diagnoses and current medicines in brief; findings and history live on History. */
export function CurrentCare({
  record,
  sourceId,
}: {
  record: PatientRecord;
  sourceId: DataSourceId;
}) {
  const diagnoses = record.conditions
    .filter((condition) => condition.isActive && conditionGroup(condition.concept) === 'diagnosis')
    .sort((a, b) => compareNewestFirst(a.onset ?? a.recorded, b.onset ?? b.recorded));
  const medications = record.medications.filter((medication) => medication.status === 'active');
  return (
    <section aria-labelledby="current-heading" className="panel">
      <h2 id="current-heading">Current problems and medications</h2>
      <h3>Active diagnoses</h3>
      {diagnoses.length === 0 ? (
        <EmptyState>No active diagnoses.</EmptyState>
      ) : (
        <ul className="compact-list">
          {diagnoses.map((condition) => (
            <li key={condition.id}>
              <span className="item-name">{condition.concept.display}</span>
              {(condition.onset ?? condition.recorded) && (
                <span className="item-meta">
                  Since {formatFhirDate(condition.onset ?? condition.recorded)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <h3>Current medications</h3>
      {medications.length === 0 ? (
        <EmptyState>No active medications.</EmptyState>
      ) : (
        <ul className="compact-list">
          {medications.map((medication) => (
            <li key={medication.id}>
              <span className="item-name">{medication.concept.display}</span>
              {medication.lastPrescribedOn && (
                <span className="item-meta">
                  Last prescribed {formatFhirDate(medication.lastPrescribedOn)}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="section-link">
        <Link to={recordTabPath(sourceId, record.patient.id, 'history')}>See full history</Link>
      </p>
    </section>
  );
}
