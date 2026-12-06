// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { HapiSource } from '../src/data/hapi';
import { DATA_SOURCES } from '../src/data/sources';

// The app shares one live source per session, and it caches the patient list; each test
// gets a fresh one so a list loaded by one test never answers for the next.
beforeEach(() => {
  DATA_SOURCES.hapi = new HapiSource();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Answers the live server's patient search and the bundled index, nothing else. */
function stubFetch(liveResponse: () => Response) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      if (input.startsWith('https://hapi.fhir.org/')) return liveResponse();
      if (input.endsWith('index.json')) {
        return json([{ id: 'b1', name: 'Bundled Bea', gender: 'female' }]);
      }
      return new Response('', { status: 404 });
    }),
  );
}

const renderApp = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

describe('data source routing', () => {
  it('lists live patients under /live, with live links and the live notice', async () => {
    stubFetch(() =>
      json({
        resourceType: 'Bundle',
        type: 'searchset',
        entry: [{ resource: { resourceType: 'Patient', id: 'p1', name: [{ text: 'Ana Live' }] } }],
      }),
    );
    renderApp('/live');
    expect(await screen.findByRole('link', { name: 'Ana Live' })).toHaveAttribute(
      'href',
      '/live/patients/p1',
    );
    expect(screen.getByRole('complementary', { name: 'About live mode' })).toBeInTheDocument();
    const toggle = screen.getByRole('navigation', { name: 'Data source' });
    expect(within(toggle).getByRole('link', { name: /Live HAPI/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(within(toggle).getByRole('link', { name: 'Bundled' })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('offers the bundled data when the live server fails, and switching works', async () => {
    stubFetch(() => new Response('', { status: 503 }));
    const user = userEvent.setup();
    renderApp('/live');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The data source is unavailable');
    await user.click(
      within(alert).getByRole('link', { name: 'Switch to the bundled synthetic data' }),
    );
    expect(await screen.findByRole('link', { name: 'Bundled Bea' })).toHaveAttribute(
      'href',
      '/patients/b1',
    );
    expect(
      screen.queryByRole('complementary', { name: 'About live mode' }),
    ).not.toBeInTheDocument();
  });

  it('shows a live record with its own badge, readable code labels and the lab range', async () => {
    const searchset = (resources: unknown[]) =>
      json({
        resourceType: 'Bundle',
        type: 'searchset',
        entry: resources.map((resource) => ({ resource })),
      });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const url = new URL(input);
        if (url.pathname.endsWith('/Patient/p1')) {
          return json({
            resourceType: 'Patient',
            id: 'p1',
            name: [{ text: 'Ana Live' }],
            gender: 'male',
            birthDate: '1962-11-20',
          });
        }
        if (url.pathname.endsWith('/Condition')) {
          return searchset([
            {
              resourceType: 'Condition',
              id: 'c1',
              clinicalStatus: { coding: [{ code: 'active' }] },
              code: {
                coding: [
                  { system: 'http://hl7.org/fhir/sid/icd-10', code: 'E11', display: 'Diabetes' },
                ],
              },
            },
            {
              resourceType: 'Condition',
              id: 'c2',
              clinicalStatus: { coding: [{ code: 'active' }] },
              code: {
                coding: [{ system: 'https://local.example/codes', code: 'X1', display: 'Local' }],
              },
            },
          ]);
        }
        if (url.pathname.endsWith('/Observation')) {
          return searchset([
            {
              resourceType: 'Observation',
              id: 'o1',
              status: 'final',
              category: [{ coding: [{ code: 'laboratory' }] }],
              code: {
                coding: [{ system: 'http://loinc.org', code: '2345-7', display: 'Glucosa' }],
              },
              effectiveDateTime: '2026-10-13',
              valueQuantity: { value: 105, unit: 'mg/dL', code: 'mg/dL' },
              referenceRange: [
                {
                  low: { value: 70, code: 'mg/dL' },
                  high: { value: 110, code: 'mg/dL' },
                  appliesTo: [
                    { coding: [{ system: 'http://snomed.info/sct', code: '248153007' }] },
                  ],
                  age: { low: { value: 18, code: 'a' }, high: { value: 120, code: 'a' } },
                },
              ],
            },
          ]);
        }
        return searchset([]);
      }),
    );
    const user = userEvent.setup();
    renderApp('/live/patients/p1/history');
    expect(await screen.findByRole('heading', { level: 1, name: 'Ana Live' })).toBeInTheDocument();
    expect(screen.getByText('Public test record')).toBeInTheDocument();
    expect(screen.getByText('ICD-10 code', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('Other code', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('https://local.example/codes')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Labs' }));
    const glucoseRow = screen.getByRole('row', { name: /Glucosa/ });
    // 105 is high by the illustrative 70–99, but normal by the lab's own adult-male range.
    expect(glucoseRow).toHaveTextContent('70–110 mg/dL');
    expect(within(glucoseRow).getByText('Normal')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '← Back to patients' })).toHaveAttribute(
      'href',
      '/live',
    );
  });
});
