import { useCallback, useEffect, useState } from 'react';

export type AsyncState<T> =
  { status: 'loading' } | { status: 'success'; data: T } | { status: 'error'; error: unknown };

/**
 * Runs `load` whenever `key` changes, aborting the previous run so a slow response can
 * never overwrite a newer one. `retry` re-runs the same load.
 */
export function useAsync<T>(
  load: (signal: AbortSignal) => Promise<T>,
  key: string,
): AsyncState<T> & { retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ forKey: string; value: AsyncState<T> }>({
    forKey: `${key}#${attempt}`,
    value: { status: 'loading' },
  });
  const currentKey = `${key}#${attempt}`;

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) {
          setState({ forKey: currentKey, value: { status: 'success', data } });
        }
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setState({ forKey: currentKey, value: { status: 'error', error } });
        }
      },
    );
    return () => controller.abort();
    // `load` is intentionally excluded: callers pass inline closures, and `key` captures
    // everything that should trigger a reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentKey]);

  const retry = useCallback(() => setAttempt((count) => count + 1), []);
  // A stale result (from a previous key) is shown as loading, never as the new page's data.
  const value: AsyncState<T> = state.forKey === currentKey ? state.value : { status: 'loading' };
  return { ...value, retry };
}
