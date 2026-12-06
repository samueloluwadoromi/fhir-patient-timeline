import { useMemo } from 'react';
import { Link, Outlet, useLocation, useParams } from 'react-router';
import { ErrorState } from '../components/ErrorState';
import { PatientHeader } from '../components/PatientHeader';
import { PatientSidePanel } from '../components/PatientSidePanel';
import { RecordTabs } from '../components/RecordTabs';
import { SwitchToBundledLink } from '../components/SourceToggle';
import { LoadingState } from '../components/StatusMessages';
import { SummaryCards } from '../components/SummaryCards';
import { TruncationNotice } from '../components/TruncationNotice';
import { patientListPath, recordTabFromPath, recordTabLabel } from '../config/routes';
import { useDataSource } from '../data/DataSourceContext';
import { summarizeRecord } from '../domain/summary';
import { buildTimeline } from '../domain/timeline';
import { useAsync } from '../hooks/useAsync';
import { usePageTitle } from '../hooks/usePageTitle';
import type { RecordContext } from '../hooks/usePatientRecord';

/**
 * Loads a patient's record once and frames every section of it: header, summary cards
 * and section links stay put while the sections below change.
 */
export function PatientLayout() {
  const { patientId = '' } = useParams();
  const source = useDataSource();
  const tab = recordTabFromPath(useLocation().pathname) ?? 'overview';
  const record = useAsync(
    (signal) => source.getPatientRecord(patientId, signal),
    `${source.id}:${patientId}`,
  );
  const data = record.status === 'success' ? record.data : null;
  const derived = useMemo(() => {
    if (!data) return null;
    const timeline = buildTimeline(data);
    return { timeline, summary: summarizeRecord(data, timeline) };
  }, [data]);
  usePageTitle(data ? `${data.patient.name} · ${recordTabLabel(tab)}` : 'Patient record');

  return (
    <div className="record-shell">
      <PatientSidePanel currentPatientId={patientId} />
      <article aria-labelledby="patient-heading" className="patient-record">
        <p className="back-link">
          <Link to={patientListPath(source.id)}>← Back to patients</Link>
        </p>
        {record.status === 'loading' && (
          <>
            <h1 id="patient-heading">Patient record</h1>
            <LoadingState label="Loading patient record…" />
          </>
        )}
        {record.status === 'error' && (
          <>
            <h1 id="patient-heading">Patient record</h1>
            <ErrorState error={record.error} onRetry={record.retry}>
              <p>
                <Link to={patientListPath(source.id)}>Return to the patient list</Link>
              </p>
              <SwitchToBundledLink sourceId={source.id} />
            </ErrorState>
          </>
        )}
        {data && derived && (
          <>
            <PatientHeader patient={data.patient} />
            <TruncationNotice sections={data.truncatedSections} />
            <SummaryCards
              summary={derived.summary}
              sourceId={source.id}
              patientId={data.patient.id}
            />
            <RecordTabs sourceId={source.id} patientId={data.patient.id} />
            <div className="record-section">
              <Outlet context={{ record: data, ...derived } satisfies RecordContext} />
            </div>
          </>
        )}
      </article>
    </div>
  );
}
