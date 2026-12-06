import { ageInYears } from '../domain/dates';
import { formatFhirDate, GENDER_LABELS } from '../domain/format';
import { useDataSource } from '../data/DataSourceContext';
import type { PatientSummary } from '../domain/types';

export function PatientHeader({ patient, today }: { patient: PatientSummary; today?: Date }) {
  const age = ageInYears(patient.birthDate, today);
  const source = useDataSource();
  return (
    <header className="patient-header">
      <div className="patient-header-title">
        <h1 id="patient-heading">{patient.name}</h1>
        <span className="synthetic-badge">{source.recordBadge}</span>
      </div>
      <dl className="patient-facts">
        <div>
          <dt>Age</dt>
          <dd>{age !== null ? `${age} years` : 'Unknown'}</dd>
        </div>
        <div>
          <dt>Gender</dt>
          <dd>{GENDER_LABELS[patient.gender]}</dd>
        </div>
        <div>
          <dt>Date of birth</dt>
          <dd>{patient.birthDate ? formatFhirDate(patient.birthDate) : 'Unknown'}</dd>
        </div>
      </dl>
    </header>
  );
}
