import { useId, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { recordTabFromPath, recordTabPath } from '../config/routes';
import { useDataSource } from '../data/DataSourceContext';
import { ageInYears } from '../domain/dates';
import { GENDER_LABELS } from '../domain/format';
import { useAsync } from '../hooks/useAsync';
import { usePatientSearch } from '../hooks/usePatientSearch';
import { LoadingState } from './StatusMessages';

/** Remembers whether the panel is open between visits ("open" / "closed"). */
export const SIDE_PANEL_STORAGE_KEY = 'fhir-timeline:side-panel';

function readOpen(): boolean {
  try {
    return localStorage.getItem(SIDE_PANEL_STORAGE_KEY) !== 'closed';
  } catch {
    return true; // Storage blocked: start open.
  }
}

function writeOpen(open: boolean): void {
  try {
    localStorage.setItem(SIDE_PANEL_STORAGE_KEY, open ? 'open' : 'closed');
  } catch {
    // Storage blocked: the choice lasts for this visit only.
  }
}

/**
 * The patient list beside a record (desktop only, via CSS), so moving between patients
 * needs no trip back to the list. Links keep the section being viewed. Its own loading
 * and error states never block the record next to it.
 */
export function PatientSidePanel({ currentPatientId }: { currentPatientId: string }) {
  const source = useDataSource();
  const section = recordTabFromPath(useLocation().pathname) ?? 'overview';
  const [open, setOpen] = useState(readOpen);
  const [query, setQuery] = useState('');
  const patients = useAsync((signal) => source.listPatients(signal), source.id);
  const bodyId = useId();
  const searchId = useId();

  function toggle() {
    setOpen(!open);
    writeOpen(!open);
  }

  const search = usePatientSearch(patients.status === 'success' ? patients.data : [], query);
  const visible = search.visible;

  return (
    <nav aria-label="Patients" className={`side-panel${open ? '' : ' side-panel-closed'}`}>
      <button
        type="button"
        className="secondary-button side-panel-toggle"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={toggle}
      >
        <span aria-hidden="true">{open ? '«' : '»'}</span>{' '}
        {open ? 'Hide patient list' : 'Show patient list'}
      </button>
      <div id={bodyId} className="side-panel-body" hidden={!open}>
        <div className="side-panel-search">
          <label htmlFor={searchId}>Find a patient</label>
          <input
            id={searchId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
          />
        </div>
        {patients.status === 'loading' && <LoadingState label="Loading patients…" />}
        {patients.status === 'error' && (
          <div className="side-panel-error">
            <p>Couldn&apos;t load the patient list.</p>
            <button type="button" className="secondary-button" onClick={patients.retry}>
              Try again
            </button>
          </div>
        )}
        {search.scope === 'server' && search.status === 'searching' && (
          <p className="item-meta" role="status">
            Searching the server…
          </p>
        )}
        {search.scope === 'server' && search.status === 'error' && (
          <div className="side-panel-error" role="status">
            <p>Couldn&apos;t search the server; showing loaded patients.</p>
            <button type="button" className="secondary-button" onClick={search.retry}>
              Try again
            </button>
          </div>
        )}
        {patients.status === 'success' &&
          (visible.length === 0 ? (
            <p className="item-meta">No patients match.</p>
          ) : (
            <ul className="side-panel-list">
              {visible.map((patient) => {
                const age = ageInYears(patient.birthDate);
                const isCurrent = patient.id === currentPatientId;
                return (
                  <li key={patient.id}>
                    <Link
                      to={recordTabPath(source.id, patient.id, section)}
                      aria-current={isCurrent ? 'page' : undefined}
                    >
                      <span className="side-panel-name">{patient.name}</span>
                      <span className="side-panel-meta">
                        {age !== null ? `${age} · ` : ''}
                        {GENDER_LABELS[patient.gender]}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ))}
      </div>
    </nav>
  );
}
