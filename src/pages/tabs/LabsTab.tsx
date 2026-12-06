import { useMemo } from 'react';
import { LabsTable } from '../../components/LabsTable';
import { recordTabPath, trendSearch } from '../../config/routes';
import { useDataSource } from '../../data/DataSourceContext';
import { buildLabTrends } from '../../domain/trends';
import { usePatientRecord } from '../../hooks/usePatientRecord';

export function LabsTab() {
  const record = usePatientRecord();
  const source = useDataSource();
  const charted = useMemo(
    () => new Set(buildLabTrends(record.labs, record.patient).map((trend) => trend.key)),
    [record.labs, record.patient],
  );
  return (
    <LabsTable
      labs={record.labs}
      patient={record.patient}
      trendHref={(testKey) =>
        charted.has(testKey)
          ? recordTabPath(source.id, record.patient.id, 'trends', trendSearch(testKey))
          : null
      }
    />
  );
}
