import type { ReactNode } from 'react';

export function LoadingState({ label }: { label: string }) {
  return (
    <p role="status" className="status-message">
      <span className="spinner" aria-hidden="true" />
      {label}
    </p>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="status-message empty-state">{children}</p>;
}
