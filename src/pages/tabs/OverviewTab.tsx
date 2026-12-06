import { CurrentCare } from '../../components/CurrentCare';
import { NeedsAttention } from '../../components/NeedsAttention';
import { RecentActivity } from '../../components/RecentActivity';
import { useDataSource } from '../../data/DataSourceContext';
import {
  usePatientRecord,
  useRecordSummary,
  useRecordTimeline,
} from '../../hooks/usePatientRecord';

/** The record's story in one screen; every block links to its full section. */
export function OverviewTab() {
  const record = usePatientRecord();
  const source = useDataSource();
  const summary = useRecordSummary();
  const timeline = useRecordTimeline();
  return (
    <div className="overview">
      <NeedsAttention record={record} summary={summary} sourceId={source.id} />
      <div className="record-grid">
        <RecentActivity events={timeline} sourceId={source.id} patientId={record.patient.id} />
        <CurrentCare record={record} sourceId={source.id} />
      </div>
    </div>
  );
}
