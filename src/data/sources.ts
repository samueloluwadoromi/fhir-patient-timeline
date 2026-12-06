import { BundledSource } from './bundled';
import { HapiSource } from './hapi';
import type { DataSource, DataSourceId } from './source';

/** One instance per source for the app's lifetime, so caches (the bundled index) are shared. */
export const DATA_SOURCES: Record<DataSourceId, DataSource> = {
  bundled: new BundledSource(),
  hapi: new HapiSource(),
};

export const DEFAULT_SOURCE_ID: DataSourceId = 'bundled';
