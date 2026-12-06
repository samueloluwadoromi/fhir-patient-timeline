import { useId, useState } from 'react';
import { Link } from 'react-router';
import { patientPath } from '../config/routes';
import { useDataSource } from '../data/DataSourceContext';
import { ageInYears } from '../domain/dates';
import { GENDER_LABELS } from '../domain/format';
import type { PatientSummary } from '../domain/types';
import { usePatientSearch, type PatientSearch } from '../hooks/usePatientSearch';
import { EmptyState } from './StatusMessages';

export function PatientList({ patients, today }: { patients: PatientSummary[]; today?: Date }) {
  const source = useDataSource();
  const [query, setQuery] = useState('');
  const searchId = useId();
  const search = usePatientSearch(patients, query);
  const visible = search.visible;

  if (patients.length === 0) {
    return <EmptyState>No patients are available in this data source.</EmptyState>;
  }

  return (
    <>
      <div className="search">
        <label htmlFor={searchId}>Search patients by name</label>
        <input
          id={searchId}
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          autoComplete="off"
        />
      </div>
      <p role="status" className="result-count">
        {searchStatus(search, patients.length, query.trim())}
      </p>
      {search.scope === 'server' && search.status === 'error' && (
        <button type="button" className="secondary-button" onClick={search.retry}>
          Try again
        </button>
      )}
      {visible.length === 0 ? (
        <EmptyState>No patients match your search. Try a different name.</EmptyState>
      ) : (
        <div className="table-scroll patient-table">
          <table className="data-table">
            <caption className="visually-hidden">Patients</caption>
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Age</th>
                <th scope="col">Gender</th>
                <th scope="col">Active conditions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((patient) => {
                const age = ageInYears(patient.birthDate, today);
                return (
                  <tr key={patient.id}>
                    <th scope="row">
                      <Link to={patientPath(source.id, patient.id)}>{patient.name}</Link>
                    </th>
                    <td>{age ?? 'Unknown'}</td>
                    <td>{GENDER_LABELS[patient.gender]}</td>
                    <td>{patient.activeConditionCount ?? 'Not available'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function searchStatus(search: PatientSearch, loadedCount: number, query: string): string {
  const shown = search.visible.length;
  if (search.scope === 'loaded') {
    return shown === loadedCount
      ? `${loadedCount} patients`
      : `${shown} of ${loadedCount} patients match "${query}"`;
  }
  if (search.status === 'searching') {
    return `${shown} of ${loadedCount} loaded patients match "${query}". Searching the server…`;
  }
  if (search.status === 'error') {
    return `Couldn't search the server. Showing matches among the ${loadedCount} loaded patients.`;
  }
  return `${shown} ${shown === 1 ? 'patient' : 'patients'} on the server match "${query}"`;
}
