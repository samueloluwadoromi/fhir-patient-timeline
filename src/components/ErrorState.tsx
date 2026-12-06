import type { ReactNode } from 'react';
import { describeError } from '../data/source';

/** Announced immediately (role="alert") with a plain explanation and a way forward. */
export function ErrorState({
  error,
  onRetry,
  children,
}: {
  error: unknown;
  onRetry?: () => void;
  children?: ReactNode;
}) {
  const { title, message, kind } = describeError(error);
  // Retrying cannot make a missing record appear, so "not found" offers only the way back.
  const canRetry = onRetry !== undefined && kind !== 'not-found';
  return (
    <div role="alert" className="error-state">
      <h2>{title}</h2>
      <p>{message}</p>
      {children}
      {canRetry && (
        <button type="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
