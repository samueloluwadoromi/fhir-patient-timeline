import { ConditionsList } from '../../components/ConditionsList';
import { MedicationsList } from '../../components/MedicationsList';
import { usePatientRecord } from '../../hooks/usePatientRecord';

export function HistoryTab() {
  const record = usePatientRecord();
  return (
    <div className="record-grid">
      <ConditionsList conditions={record.conditions} />
      <MedicationsList medications={record.medications} />
    </div>
  );
}
