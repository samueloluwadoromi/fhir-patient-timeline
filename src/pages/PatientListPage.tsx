import { ErrorState } from '../components/ErrorState';
import { PatientList } from '../components/PatientList';
import { SwitchToBundledLink } from '../components/SourceToggle';
import { LoadingState } from '../components/StatusMessages';
import { useDataSource } from '../data/DataSourceContext';
import { useAsync } from '../hooks/useAsync';
import { usePageTitle } from '../hooks/usePageTitle';

export function PatientListPage() {
  usePageTitle('Patients');
  const source = useDataSource();
  const patients = useAsync((signal) => source.listPatients(signal), source.id);

  return (
    <section aria-labelledby="patients-heading">
      <h1 id="patients-heading">Patients</h1>
      <p className="lede">
        Source: {source.label}. {source.description}
      </p>
      {patients.status === 'loading' && <LoadingState label="Loading patients…" />}
      {patients.status === 'error' && (
        <ErrorState error={patients.error} onRetry={patients.retry}>
          <SwitchToBundledLink sourceId={source.id} />
        </ErrorState>
      )}
      {patients.status === 'success' && <PatientList patients={patients.data} />}
    </section>
  );
}
