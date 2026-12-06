import { Outlet } from 'react-router';
import { DataSourceProvider } from '../data/DataSourceProvider';
import type { DataSourceId } from '../data/source';
import { DATA_SOURCES } from '../data/sources';
import { SwitchToBundledLink } from './SourceToggle';

/** Provides one data source to every page under its route prefix. */
export function SourceScope({ sourceId }: { sourceId: DataSourceId }) {
  return (
    <DataSourceProvider source={DATA_SOURCES[sourceId]}>
      {sourceId === 'hapi' && (
        <aside aria-label="About live mode" className="live-notice">
          <p>
            <strong>Live mode</strong> reads from the public HAPI FHIR test server (hapi.fhir.org).
            Anyone can upload test data there, so records may be incomplete, unusual or removed at
            any time, and the server can be slow or down. This viewer only reads; it never sends
            data.
          </p>
          <SwitchToBundledLink sourceId={sourceId} />
        </aside>
      )}
      <Outlet />
    </DataSourceProvider>
  );
}
