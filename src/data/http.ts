import { DataSourceError } from './source';

export interface FetchJsonOptions {
  /** The caller's cancellation (navigation away, StrictMode remount). */
  signal?: AbortSignal;
  /** Fails with a "timeout" error after this long. Omit for no limit. */
  timeoutMs?: number;
  /** Statuses that mean "this record does not exist" for this source. */
  notFoundStatuses?: readonly number[];
  /** Plain words naming what was being loaded, for error messages. */
  what: string;
}

/**
 * GET a JSON document and translate every failure into a DataSourceError the UI can
 * explain: missing → not-found, no connection → network, too slow → timeout, server
 * error or rate limit → unavailable, unparseable → invalid-data. A caller's own abort is
 * re-thrown untouched so it is never shown as an error.
 */
export async function fetchJson(url: string, options: FetchJsonOptions): Promise<unknown> {
  const { signal, timeoutMs, notFoundStatuses = [404], what } = options;
  const timeout = timeoutMs === undefined ? undefined : AbortSignal.timeout(timeoutMs);
  const signals = [signal, timeout].filter((candidate) => candidate !== undefined);
  const combined = signals.length > 1 ? AbortSignal.any(signals) : signals[0];

  const run = async () => {
    const response = await fetch(url, {
      signal: combined,
      headers: { Accept: 'application/fhir+json, application/json' },
    });
    if (notFoundStatuses.includes(response.status)) {
      throw new DataSourceError('not-found', `${what} was not found.`);
    }
    if (response.status >= 500 || response.status === 429) {
      throw new DataSourceError('unavailable', `${what}: server error (HTTP ${response.status}).`);
    }
    if (!response.ok) {
      throw new DataSourceError('network', `${what} failed (HTTP ${response.status}).`);
    }
    try {
      return (await response.json()) as unknown;
    } catch (error) {
      if (combined?.aborted) throw error;
      throw new DataSourceError('invalid-data', `${what} is not valid JSON.`, { cause: error });
    }
  };

  try {
    return await run();
  } catch (error) {
    if (error instanceof DataSourceError) throw error;
    if (signal?.aborted) throw error;
    if (timeout?.aborted) {
      throw new DataSourceError('timeout', `${what} took longer than ${timeoutMs} ms.`, {
        cause: error,
      });
    }
    throw new DataSourceError('network', `${what} could not be reached.`, { cause: error });
  }
}
