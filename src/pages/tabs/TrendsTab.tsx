import { useSearchParams } from 'react-router';
import { LabTrends } from '../../components/LabTrends';
import { TREND_TEST_PARAM } from '../../config/routes';
import { usePatientRecord } from '../../hooks/usePatientRecord';

/** The chosen test lives in the address (?test=…) so a trend can be linked to directly. */
export function TrendsTab() {
  const record = usePatientRecord();
  const [params, setParams] = useSearchParams();
  return (
    <LabTrends
      labs={record.labs}
      patient={record.patient}
      selectedKey={params.get(TREND_TEST_PARAM)}
      onSelect={(testKey) =>
        // Replace, not push: choosing tests should not fill the back button's history.
        setParams(
          (current) => {
            const next = new URLSearchParams(current);
            next.set(TREND_TEST_PARAM, testKey);
            return next;
          },
          { replace: true },
        )
      }
    />
  );
}
