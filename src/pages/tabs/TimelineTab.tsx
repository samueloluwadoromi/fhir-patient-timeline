import { Timeline } from '../../components/Timeline';
import { usePatientRecord } from '../../hooks/usePatientRecord';

export function TimelineTab() {
  return <Timeline record={usePatientRecord()} />;
}
