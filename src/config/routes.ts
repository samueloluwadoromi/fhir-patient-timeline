import type { DataSourceId } from '../data/source';

/**
 * The active source lives in the URL, so a live record's link survives a reload and is
 * shareable, and the browser's back button undoes a switch. Bundled is the default ("/").
 */
export const SOURCE_BASE_PATHS: Record<DataSourceId, string> = {
  bundled: '',
  hapi: '/live',
};

export const SOURCE_TOGGLE_LABELS: Record<DataSourceId, string> = {
  bundled: 'Bundled',
  hapi: 'Live HAPI',
};

export function patientListPath(sourceId: DataSourceId): string {
  return SOURCE_BASE_PATHS[sourceId] || '/';
}

export function patientPath(sourceId: DataSourceId, patientId: string): string {
  return `${SOURCE_BASE_PATHS[sourceId]}/patients/${encodeURIComponent(patientId)}`;
}

/** Sections of a patient record, each at its own URL so any of them can be linked to. */
export type RecordTab = 'overview' | 'labs' | 'trends' | 'timeline' | 'history';

export const RECORD_TABS: readonly { id: RecordTab; label: string; segment: string }[] = [
  { id: 'overview', label: 'Overview', segment: '' },
  { id: 'labs', label: 'Labs', segment: 'labs' },
  { id: 'trends', label: 'Trends', segment: 'trends' },
  { id: 'timeline', label: 'Timeline', segment: 'timeline' },
  { id: 'history', label: 'History', segment: 'history' },
];

export function recordTabLabel(tab: RecordTab): string {
  return RECORD_TABS.find((candidate) => candidate.id === tab)?.label ?? '';
}

/** `search` is a ready-made query string such as "?test=…", or empty. */
export function recordTabPath(
  sourceId: DataSourceId,
  patientId: string,
  tab: RecordTab,
  search = '',
): string {
  const segment = RECORD_TABS.find((candidate) => candidate.id === tab)?.segment ?? '';
  return `${patientPath(sourceId, patientId)}${segment ? `/${segment}` : ''}${search}`;
}

const escapeForRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SOURCE_PREFIXES = Object.values(SOURCE_BASE_PATHS).filter(Boolean).map(escapeForRegExp);
/** "/patients/:id" or "/live/patients/:id", then an optional section segment. */
const RECORD_PATH = new RegExp(
  `^((?:${SOURCE_PREFIXES.join('|')})?/patients/[^/]+)(?:/([^/]+))?/?$`,
);

/** The record section a path shows, or null when the path is not a record page. */
export function recordTabFromPath(pathname: string): RecordTab | null {
  const match = RECORD_PATH.exec(pathname);
  if (!match) return null;
  const segment = match[2] ?? '';
  return RECORD_TABS.find((candidate) => candidate.segment === segment)?.id ?? null;
}

/**
 * Identity of the page a path shows: a record's sections are one page, so switching
 * between them keeps keyboard focus on the section link instead of moving it.
 */
export function pageKey(pathname: string): string {
  if (recordTabFromPath(pathname) === null) return pathname;
  return RECORD_PATH.exec(pathname)?.[1] ?? pathname;
}

/** Query parameter naming the lab test the Trends section shows. */
export const TREND_TEST_PARAM = 'test';

export function trendSearch(testKey: string): string {
  return `?${new URLSearchParams({ [TREND_TEST_PARAM]: testKey })}`;
}
