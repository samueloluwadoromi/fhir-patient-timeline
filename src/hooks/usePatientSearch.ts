import { useEffect, useState } from 'react';
import { useDataSource } from '../data/DataSourceContext';
import { filterPatientsByName } from '../domain/patients';
import type { PatientSummary } from '../domain/types';
import { useAsync } from './useAsync';

/** Pause after the last keystroke before asking the server, so typing sends one request. */
export const SERVER_SEARCH_DELAY_MS = 400;
/** One letter matches most of a server; it is filtered in the browser only. */
export const SERVER_SEARCH_MIN_LENGTH = 2;

export type PatientSearch =
  | { scope: 'loaded'; visible: PatientSummary[] }
  | {
      scope: 'server';
      status: 'searching' | 'error' | 'done';
      visible: PatientSummary[];
      retry: () => void;
    };

function useSettledValue(value: string, delayMs: number): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return settled;
}

/**
 * Name search shared by the patient list page and the side panel. Loaded patients are
 * always filtered at once; a source that can search its own server (live mode, whose list
 * is only a sample) is also asked, and its answer replaces the loaded matches. If that
 * search fails, the loaded matches stay, labelled as such, with a retry.
 */
export function usePatientSearch(patients: PatientSummary[], query: string): PatientSearch {
  const source = useDataSource();
  const trimmed = query.trim();
  const loadedMatches = filterPatientsByName(patients, trimmed);
  const settled = useSettledValue(trimmed, SERVER_SEARCH_DELAY_MS);
  const searchesServer =
    source.searchPatients !== undefined && trimmed.length >= SERVER_SEARCH_MIN_LENGTH;
  const askServer = searchesServer && settled.length >= SERVER_SEARCH_MIN_LENGTH;
  const server = useAsync<PatientSummary[] | null>(
    (signal) =>
      askServer && source.searchPatients
        ? source.searchPatients(settled, signal)
        : Promise.resolve(null),
    askServer ? `${source.id}:${settled}` : 'none',
  );

  if (!searchesServer) return { scope: 'loaded', visible: loadedMatches };
  const retry = server.retry;
  if (settled !== trimmed || server.status === 'loading') {
    return { scope: 'server', status: 'searching', visible: loadedMatches, retry };
  }
  if (server.status === 'error' || server.data === null) {
    return { scope: 'server', status: 'error', visible: loadedMatches, retry };
  }
  return { scope: 'server', status: 'done', visible: server.data, retry };
}
