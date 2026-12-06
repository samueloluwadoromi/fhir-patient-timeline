import { afterEach, describe, expect, it, vi } from 'vitest';
import { HAPI_LIMITS, HapiSource } from '../src/data/hapi';
import { type DataSource, DataSourceError } from '../src/data/source';

afterEach(() => vi.unstubAllGlobals());

const BASE = 'https://fhir.test/baseR4';
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const bundle = (resources: unknown[], next?: string) => ({
  resourceType: 'Bundle',
  type: 'searchset',
  entry: resources.map((resource) => ({ resource })),
  link: next ? [{ relation: 'next', url: next }] : [],
});
const PATIENT = {
  resourceType: 'Patient',
  id: 'p1',
  name: [{ text: 'Ana Live' }],
  gender: 'female',
  birthDate: '1980-01-01',
};
const LAB = (id: string, interpretation?: string) => ({
  resourceType: 'Observation',
  id,
  status: 'final',
  category: [
    {
      coding: [
        {
          system: 'http://terminology.hl7.org/CodeSystem/observation-category',
          code: 'laboratory',
        },
      ],
    },
  ],
  code: { coding: [{ system: 'http://loinc.org', code: '9999-9', display: 'Mystery' }] },
  effectiveDateTime: '2024-01-01',
  valueQuantity: { value: 12, unit: 'U/L', code: 'U/L' },
  ...(interpretation && {
    interpretation: [
      {
        coding: [
          {
            system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation',
            code: interpretation,
          },
        ],
      },
    ],
  }),
});

type Route = (url: URL) => Response | Error | Promise<never> | undefined;

/** Routes by resource path; anything unrouted is an empty searchset. Honours abort signals. */
function stubFetch(route: Route) {
  const fetchMock = vi.fn((input: string, init?: RequestInit) => {
    const signal = init?.signal;
    if (signal?.aborted) return Promise.reject(signal.reason);
    const result = route(new URL(input)) ?? json(bundle([]));
    if (result instanceof Error) return Promise.reject(result);
    if (result instanceof Promise) {
      // A request that never answers: settles only when aborted (timeout or caller).
      return new Promise<Response>((_, reject) =>
        signal?.addEventListener('abort', () => reject(signal.reason)),
      );
    }
    return Promise.resolve(result);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const urls = (fetchMock: ReturnType<typeof stubFetch>) =>
  fetchMock.mock.calls.map(([input]) => new URL(input));

async function failure(promise: Promise<unknown>) {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(DataSourceError);
  return error as DataSourceError;
}

describe('HapiSource.listPatients', () => {
  it('asks only for patients with labs, slimmed to the listed fields', async () => {
    const fetchMock = stubFetch(() =>
      json(bundle([PATIENT, { ...PATIENT, id: 'bad id!' }, { resourceType: 'Patient' }])),
    );
    const patients = await new HapiSource(BASE).listPatients();
    expect(patients).toEqual([
      {
        id: 'p1',
        name: 'Ana Live',
        birthDate: '1980-01-01',
        gender: 'female',
        activeConditionCount: null,
      },
    ]);
    const [url] = urls(fetchMock);
    expect(url.pathname).toBe('/baseR4/Patient');
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      '_has:Observation:patient:category': 'laboratory',
      _count: String(HAPI_LIMITS.patientListSize),
      _elements: 'id,name,gender,birthDate',
    });
  });

  it('returns an empty list as-is', async () => {
    stubFetch(() => json(bundle([])));
    expect(await new HapiSource(BASE).listPatients()).toEqual([]);
  });

  it.each([
    [() => new Response('', { status: 503 }), 'unavailable'],
    [() => new Response('', { status: 429 }), 'unavailable'],
    [() => new Response('', { status: 400 }), 'network'],
    [() => new TypeError('Failed to fetch'), 'network'],
    [() => new Response('<html>', { status: 200 }), 'invalid-data'],
    [() => json({ resourceType: 'OperationOutcome' }), 'invalid-data'],
  ])('maps failure %# to a plain error kind', async (response, kind) => {
    stubFetch(() => response());
    expect((await failure(new HapiSource(BASE).listPatients())).kind).toBe(kind);
  });

  it('times out a server that never answers', async () => {
    stubFetch(() => new Promise<never>(() => {}));
    const source = new HapiSource(BASE, { ...HAPI_LIMITS, timeoutMs: 20 });
    expect((await failure(source.listPatients())).kind).toBe('timeout');
  });

  it('loads the list once and shares it', async () => {
    const fetchMock = stubFetch(() => json(bundle([PATIENT])));
    const source = new HapiSource(BASE);
    const [first, second] = await Promise.all([source.listPatients(), source.listPatients()]);
    expect(await source.listPatients()).toEqual(first);
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries after a failed load', async () => {
    let calls = 0;
    const fetchMock = stubFetch(() =>
      ++calls === 1 ? new Response('', { status: 503 }) : json(bundle([PATIENT])),
    );
    const source = new HapiSource(BASE);
    expect((await failure(source.listPatients())).kind).toBe('unavailable');
    expect(await source.listPatients()).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('one caller aborting does not fail another caller sharing the load', async () => {
    stubFetch(() => json(bundle([PATIENT])));
    // Called through the DataSource interface, as the UI does (useAsync passes a signal).
    const source: DataSource = new HapiSource(BASE);
    const controller = new AbortController();
    controller.abort();
    const first = source.listPatients(controller.signal);
    const second = source.listPatients();
    await first.catch(() => undefined);
    expect(await second).toHaveLength(1);
  });
});

describe('HapiSource.searchPatients', () => {
  it('asks the server for every word of the name, among patients with labs', async () => {
    const fetchMock = stubFetch(() => json(bundle([PATIENT])));
    const found = await new HapiSource(BASE).searchPatients('  Ana   Live ');
    expect(found.map((patient) => patient.id)).toEqual(['p1']);
    const [url] = urls(fetchMock);
    expect(url.pathname).toBe('/baseR4/Patient');
    expect(url.searchParams.getAll('name')).toEqual(['Ana', 'Live']);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      '_has:Observation:patient:category': 'laboratory',
      _count: String(HAPI_LIMITS.patientListSize),
      _elements: 'id,name,gender,birthDate',
    });
  });

  it('sends nothing for a blank query', async () => {
    const fetchMock = stubFetch(() => json(bundle([PATIENT])));
    expect(await new HapiSource(BASE).searchPatients('   ')).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('caps what it sends: query length and number of words', async () => {
    const fetchMock = stubFetch(() => json(bundle([])));
    const source = new HapiSource(BASE);
    await source.searchPatients('x'.repeat(500));
    await source.searchPatients('a b c d e f g h');
    const [long, many] = urls(fetchMock);
    expect(long.searchParams.get('name')).toHaveLength(HAPI_LIMITS.searchMaxLength);
    expect(many.searchParams.getAll('name')).toHaveLength(HAPI_LIMITS.searchMaxWords);
  });

  it('is cancelled by its own caller (each search is separate)', async () => {
    stubFetch(() => new Promise<never>(() => {}));
    const controller = new AbortController();
    const search = new HapiSource(BASE).searchPatients('ana', controller.signal);
    controller.abort();
    await expect(search).rejects.toBeDefined();
  });
});

describe('HapiSource.getPatientRecord', () => {
  it('combines patient, conditions, labs and medications (with included Medication)', async () => {
    const fetchMock = stubFetch((url) => {
      if (url.pathname.endsWith('/Patient/p1')) return json(PATIENT);
      if (url.pathname.endsWith('/Observation')) return json(bundle([LAB('o1', 'H')]));
      if (url.pathname.endsWith('/MedicationRequest')) {
        return json(
          bundle([
            {
              resourceType: 'MedicationRequest',
              id: 'mr1',
              status: 'active',
              authoredOn: '2023-01-01',
              medicationReference: { reference: 'Medication/med1' },
            },
            { resourceType: 'Medication', id: 'med1', code: { text: 'Lisinopril 10 MG' } },
          ]),
        );
      }
      return undefined;
    });
    const record = await new HapiSource(BASE).getPatientRecord('p1');
    expect(record.patient.name).toBe('Ana Live');
    expect(record.medications.map((medication) => medication.concept.display)).toEqual([
      'Lisinopril 10 MG',
    ]);
    expect(record.labs[0].reportedFlag).toBe('high');
    expect(record.truncatedSections).toEqual([]);

    const searched = urls(fetchMock);
    expect(searched.every((url) => url.searchParams.get('patient') !== 'p2')).toBe(true);
    const medicationSearch = searched.find((url) => url.pathname.endsWith('/MedicationRequest'));
    expect(medicationSearch?.searchParams.get('_include')).toBe('MedicationRequest:medication');
    const labSearch = searched.find((url) => url.pathname.endsWith('/Observation'));
    expect(labSearch?.searchParams.get('category')).toBe('laboratory');
  });

  it('follows next links up to the page cap, then marks the section partial', async () => {
    let labPages = 0;
    const fetchMock = stubFetch((url) => {
      if (url.pathname.endsWith('/Patient/p1')) return json(PATIENT);
      if (url.pathname.endsWith('/Observation') || url.searchParams.has('_getpages')) {
        labPages += 1;
        return json(bundle([LAB(`o${labPages}`)], `${BASE}?_getpages=abc&page=${labPages}`));
      }
      return undefined;
    });
    const source = new HapiSource(BASE, { ...HAPI_LIMITS, maxPages: 3 });
    const record = await source.getPatientRecord('p1');
    expect(record.labs).toHaveLength(3);
    expect(record.truncatedSections).toEqual(['labs']);
    expect(urls(fetchMock).filter((url) => url.searchParams.has('_getpages'))).toHaveLength(2);
  });

  it('refuses a paging link to another host', async () => {
    stubFetch((url) => {
      if (url.pathname.endsWith('/Patient/p1')) return json(PATIENT);
      if (url.pathname.endsWith('/Condition')) return json(bundle([], 'https://evil.test/x'));
      return undefined;
    });
    expect((await failure(new HapiSource(BASE).getPatientRecord('p1'))).kind).toBe('invalid-data');
  });

  it.each([404, 410])('reports HTTP %i for the patient as not found', async (status) => {
    stubFetch((url) =>
      url.pathname.endsWith('/Patient/gone') ? new Response('', { status }) : undefined,
    );
    expect((await failure(new HapiSource(BASE).getPatientRecord('gone'))).kind).toBe('not-found');
  });

  it('refuses unsafe ids without any request', async () => {
    const fetchMock = stubFetch(() => undefined);
    expect((await failure(new HapiSource(BASE).getPatientRecord('../Patient'))).kind).toBe(
      'not-found',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a response that is not the requested patient', async () => {
    stubFetch((url) =>
      url.pathname.endsWith('/Patient/p1') ? json({ ...PATIENT, id: 'someone-else' }) : undefined,
    );
    expect((await failure(new HapiSource(BASE).getPatientRecord('p1'))).kind).toBe('invalid-data');
  });
});
