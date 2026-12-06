import { Link } from 'react-router';
import { recordTabPath } from '../config/routes';
import type { DataSourceId } from '../data/source';
import { formatFhirDate } from '../domain/format';
import type { RecordSummary } from '../domain/summary';

interface SummaryCardsProps {
  summary: RecordSummary;
  sourceId: DataSourceId;
  patientId: string;
}

/** The record at a glance: four figures, each readable as plain text. */
export function SummaryCards({ summary, sourceId, patientId }: SummaryCardsProps) {
  const outOfRange = summary.outOfRange.length;
  return (
    <ul aria-label="Record summary" className="summary-cards">
      <li className="summary-card">
        <span className="card-label">Active conditions</span>
        <span className="card-value">{summary.activeConditionCount}</span>
      </li>
      <li className="summary-card">
        <span className="card-label">Active medications</span>
        <span className="card-value">{summary.activeMedicationCount}</span>
      </li>
      <li className={`summary-card${outOfRange > 0 ? ' summary-card-alert' : ''}`}>
        <span className="card-label">Latest results out of range</span>
        <span className="card-value">
          <Link to={recordTabPath(sourceId, patientId, 'labs')}>
            {outOfRange > 0 ? outOfRange : 'None'} of {summary.latestLabCount}
          </Link>
        </span>
      </li>
      <li className="summary-card">
        <span className="card-label">Latest activity</span>
        <span className="card-value card-value-text">
          {summary.latestActivity ? formatFhirDate(summary.latestActivity) : 'No activity recorded'}
        </span>
      </li>
    </ul>
  );
}
