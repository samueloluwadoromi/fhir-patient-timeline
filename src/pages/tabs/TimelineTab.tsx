import { Timeline } from '../../components/Timeline';
import { useRecordTimeline } from '../../hooks/usePatientRecord';

export function TimelineTab() {
  return <Timeline events={useRecordTimeline()} />;
}
