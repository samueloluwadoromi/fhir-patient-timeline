import { useMemo } from 'react';
import { CurrentCare } from '../../components/CurrentCare';
import { NeedsAttention } from '../../components/NeedsAttention';
import { RecentActivity } from '../../components/RecentActivity';
import { useDataSource } from '../../data/DataSourceContext';
import { summarizeRecord } from '../../domain/summary';
import { usePatientRecord } from '../../hooks/usePatientRecord';

/** The record's story in one screen; every block links to its full section. */
export function OverviewTab() {
  const record = usePatientRecord();
  const source = useDataSource();
  const summary = useMemo(() => summarizeRecord(record), [record]);
  return (
    <div className="overview">
      <NeedsAttention record={record} summary={summary} sourceId={source.id} />
      <div className="record-grid">
        <RecentActivity record={record} sourceId={source.id} />
        <CurrentCare record={record} sourceId={source.id} />
      </div>
    </div>
  );
}
