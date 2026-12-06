import { Link, useMatch } from 'react-router';
import { patientListPath, SOURCE_TOGGLE_LABELS } from '../config/routes';
import type { DataSourceId } from '../data/source';

const ORDER: DataSourceId[] = ['bundled', 'hapi'];

/** Two links, not a hidden setting: switching is a navigation the back button can undo. */
export function SourceToggle() {
  const onLive = useMatch({ path: patientListPath('hapi'), end: false }) !== null;
  const active: DataSourceId = onLive ? 'hapi' : 'bundled';
  return (
    <nav aria-label="Data source" className="source-toggle">
      <span className="source-toggle-label" aria-hidden="true">
        Data:
      </span>
      {ORDER.map((sourceId) => (
        <Link
          key={sourceId}
          to={patientListPath(sourceId)}
          aria-current={sourceId === active ? 'true' : undefined}
        >
          {SOURCE_TOGGLE_LABELS[sourceId]}
          {sourceId === active && (
            <>
              {' '}
              <span className="visually-hidden">(selected)</span>
            </>
          )}
        </Link>
      ))}
    </nav>
  );
}

/** For errors in live mode: the way back to data that always works. */
export function SwitchToBundledLink({ sourceId }: { sourceId: DataSourceId }) {
  if (sourceId === 'bundled') return null;
  return (
    <p>
      <Link to={patientListPath('bundled')}>Switch to the bundled synthetic data</Link>
    </p>
  );
}
