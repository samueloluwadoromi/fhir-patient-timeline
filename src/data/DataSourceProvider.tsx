import type { ReactNode } from 'react';
import { DataSourceContext, defaultDataSource } from './DataSourceContext';
import type { DataSource } from './source';

/** Supplies the active data source; tests pass a fake through `source`. */
export function DataSourceProvider({
  source = defaultDataSource,
  children,
}: {
  source?: DataSource;
  children: ReactNode;
}) {
  return <DataSourceContext value={source}>{children}</DataSourceContext>;
}
