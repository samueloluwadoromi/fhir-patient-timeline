import { afterEach, describe, expect, it, vi } from 'vitest';
import { BundledSource } from '../src/data/bundled';
import { DataSourceError, describeError } from '../src/data/source';

afterEach(() => vi.unstubAllGlobals());

const BASE = '/base/data/patients/';
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const INDEX = [
  { id: 'p1', name: 'Ann', birthDate: '1980-01-01', gender: 'female', activeConditionCount: 0 },
];
const BUNDLE = {
  resourceType: 'Bundle',
  type: 'collection',
  entry: [{ resource: { resourceType: 'Patient', id: 'p1', name: [{ given: ['Ann'] }] } }],
};

/** Routes fetch by file name; each value is a factory so every call gets a fresh Response. */
function stubFetch(routes: Record<string, () => Response | Error>) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const route = routes[url.slice(BASE.length)];
    if (!route) return new Response('', { status: 404 });
    const result = route();
    if (result instanceof Error) throw result;
    return result;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function errorKind(promise: Promise<unknown>) {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(DataSourceError);
  return (error as DataSourceError).kind;
}

describe('BundledSource.listPatients', () => {
  it('normalizes loose index fields', async () => {
    stubFetch({ 'index.json': () => json([{ id: 'p1', name: 'Ann', gender: 'F' }]) });
    expect(await new BundledSource(BASE).listPatients()).toEqual([
      { id: 'p1', name: 'Ann', birthDate: null, gender: 'unknown', activeConditionCount: null },
    ]);
  });

  it('loads the index once, but retries after a failure', async () => {
    let calls = 0;
    const fetchMock = stubFetch({
      'index.json': () => (++calls === 1 ? new TypeError('offline') : json(INDEX)),
    });
    const source = new BundledSource(BASE);
    expect(await errorKind(source.listPatients())).toBe('network');
    expect(await source.listPatients()).toHaveLength(1);
    await source.listPatients();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('rejects an index that is not a list or has unsafe ids', async () => {
    stubFetch({ 'index.json': () => json({}) });
    expect(await errorKind(new BundledSource(BASE).listPatients())).toBe('invalid-data');
    stubFetch({ 'index.json': () => json([{ id: '../secret' }]) });
    expect(await errorKind(new BundledSource(BASE).listPatients())).toBe('invalid-data');
  });
});

describe('BundledSource.getPatientRecord', () => {
  it('loads and normalizes a listed patient', async () => {
    stubFetch({ 'index.json': () => json(INDEX), 'p1.json': () => json(BUNDLE) });
    const record = await new BundledSource(BASE).getPatientRecord('p1');
    expect(record.patient.name).toBe('Ann');
  });

  it('refuses unsafe ids without fetching anything', async () => {
    const fetchMock = stubFetch({});
    expect(await errorKind(new BundledSource(BASE).getPatientRecord('../../index'))).toBe(
      'not-found',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports not-found for ids missing from the index, even if the host answers 200', async () => {
    const fetchMock = stubFetch({
      'index.json': () => json(INDEX),
      // Like a dev server's SPA fallback: unknown paths return the app's HTML.
      'ghost.json': () => new Response('<!doctype html>', { status: 200 }),
    });
    expect(await errorKind(new BundledSource(BASE).getPatientRecord('ghost'))).toBe('not-found');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('maps 404, HTTP errors, network failures and bad JSON to error kinds', async () => {
    const cases: [() => Response | Error, string][] = [
      [() => new Response('', { status: 404 }), 'not-found'],
      [() => new Response('', { status: 500 }), 'unavailable'],
      [() => new Response('', { status: 403 }), 'network'],
      [() => new TypeError('Failed to fetch'), 'network'],
      [() => new Response('{not json', { status: 200 }), 'invalid-data'],
      [() => json({ resourceType: 'Patient' }), 'invalid-data'],
      [() => json({ resourceType: 'Bundle', type: 'collection', entry: [] }), 'invalid-data'],
    ];
    for (const [patientFile, expectedKind] of cases) {
      stubFetch({ 'index.json': () => json(INDEX), 'p1.json': patientFile });
      expect(await errorKind(new BundledSource(BASE).getPatientRecord('p1'))).toBe(expectedKind);
    }
  });

  it('one caller aborting does not fail another caller sharing the index load', async () => {
    stubFetch({ 'index.json': () => json(INDEX), 'p1.json': () => json(BUNDLE) });
    const source = new BundledSource(BASE);
    const aborted = new AbortController();
    aborted.abort();
    const first = source.getPatientRecord('p1', aborted.signal).catch(() => 'aborted');
    const second = source.getPatientRecord('p1');
    await first;
    expect((await second).patient.id).toBe('p1');
  });

  it('lets an abort of the patient file propagate as an AbortError, not a network error', async () => {
    stubFetch({ 'index.json': () => json(INDEX), 'p1.json': () => json(BUNDLE) });
    const controller = new AbortController();
    controller.abort();
    const error = await new BundledSource(BASE)
      .getPatientRecord('p1', controller.signal)
      .catch((caught: unknown) => caught);
    expect(error).not.toBeInstanceOf(DataSourceError);
    expect((error as DOMException).name).toBe('AbortError');
  });
});

describe('describeError', () => {
  it('gives plain copy for known kinds and a generic message otherwise', () => {
    expect(describeError(new DataSourceError('timeout', 'x')).title).toBe('The request timed out');
    expect(describeError(new Error('boom'))).toEqual({
      title: 'Something went wrong',
      message: 'An unexpected error occurred. Try again.',
      kind: null,
    });
  });
});
