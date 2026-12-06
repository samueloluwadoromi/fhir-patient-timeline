import type { Bundle, FhirResource, Patient } from 'fhir/r4';
import type { PatientRecord, PatientSummary, RecordSection } from '../domain/types';
import { buildPatientRecord, normalizePatient, splitBundle } from '../fhir/normalize';
import { fetchJson } from './http';
import { DataSourceError, isValidFhirId, type DataSource } from './source';

/** Public HAPI FHIR R4 test server: no key, CORS open to any origin, anyone can write to it. */
export const HAPI_BASE_URL = 'https://hapi.fhir.org/baseR4';

export interface HapiLimits {
  readonly timeoutMs: number;
  readonly patientListSize: number;
  readonly pageSize: number;
  readonly maxPages: number;
  readonly searchMaxLength: number;
  readonly searchMaxWords: number;
}

export const HAPI_LIMITS: HapiLimits = {
  /** The public server is shared and sometimes slow; past this the user gets a clear error. */
  timeoutMs: 20_000,
  /** Patients listed: most recently updated ones that have lab results. */
  patientListSize: 50,
  /** Resources per search page, and pages followed per search (so ≤ 1,000 per type). */
  pageSize: 200,
  maxPages: 5,
  /** Name search input is untrusted: cap what is sent to a shared public server. */
  searchMaxLength: 60,
  searchMaxWords: 4,
};

type SearchBundle = Bundle<FhirResource>;

/**
 * Live, read-only access to the public HAPI test server. Only GET requests are made; the
 * viewer never writes. Server data is untrusted: every response is shape-checked here and
 * normalized like the bundled data, and React escapes all text it renders.
 */
export class HapiSource implements DataSource {
  readonly id = 'hapi';
  readonly label = 'Live HAPI FHIR test server';
  readonly recordBadge = 'Public test record';
  readonly description = `Up to ${HAPI_LIMITS.patientListSize} recently updated patients that have lab results; searching by name looks through every patient on the server that has lab results.`;
  private readonly baseUrl: string;
  private readonly limits: HapiLimits;
  private patientListRequest: Promise<PatientSummary[]> | null = null;

  constructor(baseUrl = HAPI_BASE_URL, limits: HapiLimits = HAPI_LIMITS) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.limits = limits;
  }

  /**
   * Loaded once per session and shared, so moving between patients never waits for the
   * list again (a reload fetches a fresh one); a failed load is retried on the next call.
   * Like BundledSource, the shared load ignores callers' abort signals: one caller
   * cancelling must not fail the others. Its own timeout still applies.
   */
  listPatients(): Promise<PatientSummary[]> {
    this.patientListRequest ??= this.loadPatientList().catch((error: unknown) => {
      this.patientListRequest = null;
      throw error;
    });
    return this.patientListRequest;
  }

  /**
   * Server-side name search, one `name` parameter per word (FHIR ANDs repeated parameters;
   * each matches the start of any name part, ignoring case and accents). Unlike the list
   * it is not shared, so each caller's signal cancels only its own search.
   */
  async searchPatients(query: string, signal?: AbortSignal): Promise<PatientSummary[]> {
    const words = query
      .slice(0, this.limits.searchMaxLength)
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, this.limits.searchMaxWords);
    if (words.length === 0) return [];
    const params = this.patientQuery();
    for (const word of words) params.append('name', word);
    return this.fetchPatients(params, signal, 'The patient search');
  }

  private loadPatientList(): Promise<PatientSummary[]> {
    const params = this.patientQuery();
    params.set('_sort', '-_lastUpdated');
    return this.fetchPatients(params, undefined, 'The patient list');
  }

  /** Parameters every patient query shares: who qualifies, how many, which fields. */
  private patientQuery(): URLSearchParams {
    return new URLSearchParams({
      // Only patients with lab results, so a chosen record is rarely empty.
      '_has:Observation:patient:category': 'laboratory',
      _count: String(this.limits.patientListSize),
      // Full Patient resources here carry large extensions (~15 KB each); fetch only what
      // the list shows.
      _elements: 'id,name,gender,birthDate',
      _total: 'none',
    });
  }

  private async fetchPatients(
    params: URLSearchParams,
    signal: AbortSignal | undefined,
    what: string,
  ): Promise<PatientSummary[]> {
    const bundle = await this.getBundle(`Patient?${params}`, signal, what);
    return (
      resourcesOf<Patient>(bundle, 'Patient')
        .filter((patient) => patient.id !== undefined && isValidFhirId(patient.id))
        // No condition counts: they would cost one extra request per listed patient.
        .map((patient) => normalizePatient(patient))
        .filter((summary): summary is PatientSummary => summary !== null)
    );
  }

  async getPatientRecord(patientId: string, signal?: AbortSignal): Promise<PatientRecord> {
    if (!isValidFhirId(patientId)) {
      throw new DataSourceError('not-found', `No patient with id "${patientId}".`);
    }
    const patientParam = encodeURIComponent(patientId);
    const pageSize = String(this.limits.pageSize);
    const [patient, conditions, labs, medications] = await Promise.all([
      fetchJson(`${this.baseUrl}/Patient/${patientParam}`, {
        signal,
        timeoutMs: this.limits.timeoutMs,
        // 410 Gone: the server deleted it (anyone can, on a public test server).
        notFoundStatuses: [404, 410],
        what: 'The patient',
      }),
      this.searchAll(`Condition?patient=${patientParam}&_count=${pageSize}`, signal, 'Conditions'),
      this.searchAll(
        `Observation?patient=${patientParam}&category=laboratory&_sort=-date&_count=${pageSize}`,
        signal,
        'Lab results',
      ),
      this.searchAll(
        `MedicationRequest?patient=${patientParam}&_include=MedicationRequest:medication&_count=${pageSize}`,
        signal,
        'Medications',
      ),
    ]);

    if ((patient as FhirResource | null)?.resourceType !== 'Patient') {
      throw new DataSourceError('invalid-data', 'The server did not return a Patient.');
    }
    const truncatedSections: RecordSection[] = [];
    if (conditions.truncated) truncatedSections.push('conditions');
    if (labs.truncated) truncatedSections.push('labs');
    if (medications.truncated) truncatedSections.push('medications');

    const combined: SearchBundle = {
      resourceType: 'Bundle',
      type: 'collection',
      entry: [
        { resource: patient as Patient },
        ...conditions.entries,
        ...labs.entries,
        ...medications.entries,
      ],
    };
    const record = buildPatientRecord(splitBundle(combined), patientId, truncatedSections);
    if (!record) {
      throw new DataSourceError('invalid-data', 'The server returned a different patient.');
    }
    return record;
  }

  /** Runs a search and follows `next` links up to the page cap. */
  private async searchAll(path: string, signal: AbortSignal | undefined, what: string) {
    const entries: NonNullable<SearchBundle['entry']> = [];
    let url: string | null = `${this.baseUrl}/${path}`;
    for (let page = 0; url !== null && page < this.limits.maxPages; page += 1) {
      const bundle = await this.getBundle(url, signal, what);
      entries.push(...(bundle.entry ?? []));
      url = this.nextLink(bundle);
    }
    return { entries, truncated: url !== null };
  }

  private async getBundle(
    pathOrUrl: string,
    signal: AbortSignal | undefined,
    what: string,
  ): Promise<SearchBundle> {
    const url = pathOrUrl.startsWith('https://') ? pathOrUrl : `${this.baseUrl}/${pathOrUrl}`;
    const body = await fetchJson(url, { signal, timeoutMs: this.limits.timeoutMs, what });
    if ((body as FhirResource | null)?.resourceType !== 'Bundle') {
      throw new DataSourceError('invalid-data', `${what}: the server did not return a Bundle.`);
    }
    return body as SearchBundle;
  }

  /** The server's `next` page link, only if it points back at the same server. */
  private nextLink(bundle: SearchBundle): string | null {
    const next = bundle.link?.find((link) => link.relation === 'next')?.url;
    if (!next) return null;
    if (!next.startsWith(`${this.baseUrl}?`) && !next.startsWith(`${this.baseUrl}/`)) {
      throw new DataSourceError('invalid-data', 'The server sent a paging link to another host.');
    }
    return next;
  }
}

function resourcesOf<T extends FhirResource>(bundle: SearchBundle, type: T['resourceType']): T[] {
  return (bundle.entry ?? [])
    .map((entry) => entry.resource)
    .filter((resource): resource is T => resource?.resourceType === type);
}
