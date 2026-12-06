import { createContext, useContext } from 'react';
import { DATA_SOURCES, DEFAULT_SOURCE_ID } from './sources';
import type { DataSource } from './source';

export const defaultDataSource: DataSource = DATA_SOURCES[DEFAULT_SOURCE_ID];
export const DataSourceContext = createContext<DataSource>(defaultDataSource);

export function useDataSource(): DataSource {
  return useContext(DataSourceContext);
}
