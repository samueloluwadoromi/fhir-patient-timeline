import { Link, useLocation } from 'react-router';
import { RECORD_TABS, recordTabFromPath, recordTabPath } from '../config/routes';
import type { DataSourceId } from '../data/source';

/**
 * Section links, not an ARIA tab widget: each section is its own URL, so these are
 * navigations, and the browser's back button moves between them.
 */
export function RecordTabs({ sourceId, patientId }: { sourceId: DataSourceId; patientId: string }) {
  const active = recordTabFromPath(useLocation().pathname);
  return (
    <nav aria-label="Record sections" className="record-tabs">
      <ul>
        {RECORD_TABS.map((tab) => (
          <li key={tab.id}>
            <Link
              to={recordTabPath(sourceId, patientId, tab.id)}
              aria-current={tab.id === active ? 'page' : undefined}
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
