import type { PatientRecord, PatientSummary } from '../domain/types';

/**
 * Where patient data comes from. Every implementation returns normalized domain objects,
 * so the UI never handles raw FHIR and does not care which source is active.
 */
export interface DataSource {
  readonly id: DataSourceId;
  readonly label: string;
  /** One sentence on what the patient list contains. */
  readonly description: string;
  /** Badge beside a patient's name, saying what kind of record this is. */
  readonly recordBadge: string;
  listPatients(signal?: AbortSignal): Promise<PatientSummary[]>;
  /**
   * Name search run by the source itself. Present only when listPatients returns a sample
   * (live server); a source whose list is complete is searched in the browser instead.
   */
  searchPatients?(query: string, signal?: AbortSignal): Promise<PatientSummary[]>;
  getPatientRecord(patientId: string, signal?: AbortSignal): Promise<PatientRecord>;
}

export type DataSourceId = 'bundled' | 'hapi';

export type DataSourceErrorKind =
  'not-found' | 'network' | 'timeout' | 'unavailable' | 'invalid-data';

/** The only error type sources throw, so the UI can explain failures in plain words. */
export class DataSourceError extends Error {
  readonly kind: DataSourceErrorKind;

  constructor(kind: DataSourceErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'DataSourceError';
    this.kind = kind;
  }
}

// FHIR R4 `id` datatype. Ids arrive from the URL, so they are validated before any request.
const FHIR_ID_PATTERN = /^[A-Za-z0-9\-.]{1,64}$/;

export function isValidFhirId(value: string): boolean {
  return FHIR_ID_PATTERN.test(value);
}

const ERROR_COPY: Record<DataSourceErrorKind, { title: string; message: string }> = {
  'not-found': {
    title: 'Not found',
    message: 'This record does not exist in the selected data source.',
  },
  network: {
    title: 'Could not load data',
    message: 'The data could not be reached. Check your connection and try again.',
  },
  timeout: {
    title: 'The request timed out',
    message: 'The data source took too long to respond. Try again in a moment.',
  },
  unavailable: {
    title: 'The data source is unavailable',
    message: 'The server answered with an error. It may be busy or down; try again later.',
  },
  'invalid-data': {
    title: 'Unreadable data',
    message: 'The data source returned something this viewer cannot read.',
  },
};

/** Plain-language title and message for any error a load can produce. */
export function describeError(error: unknown): {
  title: string;
  message: string;
  kind: DataSourceErrorKind | null;
} {
  if (error instanceof DataSourceError) return { ...ERROR_COPY[error.kind], kind: error.kind };
  return {
    title: 'Something went wrong',
    message: 'An unexpected error occurred. Try again.',
    kind: null,
  };
}
