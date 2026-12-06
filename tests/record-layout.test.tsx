// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { pageKey, recordTabFromPath, recordTabPath } from '../src/config/routes';
import { BundledSource } from '../src/data/bundled';
import { DataSourceError, type DataSource } from '../src/data/source';
import { DATA_SOURCES } from '../src/data/sources';
import { summarizeRecord } from '../src/domain/summary';
import { buildTimeline } from '../src/domain/timeline';
import type { PatientRecord } from '../src/domain/types';

// Pass-through spy: real behaviour, but calls can be counted.
vi.mock('../src/domain/summary', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/domain/summary')>();
  return { ...actual, summarizeRecord: vi.fn(actual.summarizeRecord) };
});
vi.mock('../src/domain/timeline', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/domain/timeline')>();
  return { ...actual, buildTimeline: vi.fn(actual.buildTimeline) };
});

const RECORD: PatientRecord = {
  patient: {
    id: 'p1',
    name: 'Angel Luettgen',
    birthDate: '1974-04-15',
    gender: 'female',
    activeConditionCount: 1,
  },
  conditions: [
    {
      id: 'c1',
      concept: { display: 'Hyperlipidemia (disorder)', system: null, code: null },
      clinicalStatus: 'active',
      isActive: true,
      onset: '2016-04-25',
      abatement: null,
      recorded: null,
    },
  ],
  medications: [],
  labs: [
    {
      id: 'g1',
      concept: { display: 'Glucose', system: 'http://loinc.org', code: '2345-7' },
      effective: '2026-05-24',
      quantity: { value: 150, unit: 'mg/dL', unitCode: 'mg/dL', comparator: null },
      valueText: null,
      referenceRanges: [],
      reportedFlag: null,
    },
  ],
  truncatedSections: [],
};

const EMPTY_RECORD: PatientRecord = {
  ...RECORD,
  conditions: [],
  medications: [],
  labs: [],
};

function serveSource(overrides: Partial<DataSource> = {}) {
  const source: DataSource = {
    id: 'bundled',
    label: 'Test source',
    description: 'Fake patients for tests.',
    recordBadge: 'Synthetic patient',
    listPatients: vi.fn(async () => [RECORD.patient]),
    getPatientRecord: vi.fn(async () => RECORD),
    ...overrides,
  };
  DATA_SOURCES.bundled = source;
  return source;
}

const original = DATA_SOURCES.bundled;
beforeEach(() => {
  DATA_SOURCES.bundled = new BundledSource();
});
afterEach(() => {
  cleanup();
  DATA_SOURCES.bundled = original;
});

const renderApp = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

describe('record routes', () => {
  it('builds and reads record tab paths', () => {
    expect(recordTabPath('bundled', 'p1', 'overview')).toBe('/patients/p1');
    expect(recordTabPath('hapi', 'p1', 'labs')).toBe('/live/patients/p1/labs');
    expect(recordTabPath('bundled', 'p 1', 'trends', '?test=a%7Cb')).toBe(
      '/patients/p%201/trends?test=a%7Cb',
    );
    expect(recordTabFromPath('/patients/p1/trends')).toBe('trends');
    expect(recordTabFromPath('/live/patients/p1')).toBe('overview');
    expect(recordTabFromPath('/')).toBeNull();
    expect(recordTabFromPath('/patients/p1/nonsense')).toBeNull();
    expect(pageKey('/live/patients/p1/labs')).toBe('/live/patients/p1');
    expect(pageKey('/patients/p1')).toBe('/patients/p1');
    expect(pageKey('/live')).toBe('/live');
  });
});

describe('PatientLayout', () => {
  it('opens on the Overview tab with the summary cards', async () => {
    serveSource();
    renderApp('/patients/p1');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Angel Luettgen' }),
    ).toBeInTheDocument();
    const cards = within(screen.getByRole('list', { name: 'Record summary' })).getAllByRole(
      'listitem',
    );
    expect(cards.map((card) => card.textContent)).toEqual([
      'Active conditions1',
      'Active medications0',
      'Latest results out of range1 of 1',
      'Latest activity24 May 2026',
    ]);
    const tabs = screen.getByRole('navigation', { name: 'Record sections' });
    expect(within(tabs).getByRole('link', { name: 'Overview' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(document.title).toBe('Angel Luettgen · Overview · FHIR Patient Timeline');
  });

  it('switches tabs without reloading the record, keeping focus on the chosen tab', async () => {
    const source = serveSource();
    const user = userEvent.setup();
    renderApp('/patients/p1');
    const tabs = await screen.findByRole('navigation', { name: 'Record sections' });
    const labsTab = within(tabs).getByRole('link', { name: 'Labs' });
    await user.click(labsTab);
    expect(await screen.findByRole('heading', { name: 'Latest lab results' })).toBeInTheDocument();
    expect(labsTab).toHaveAttribute('aria-current', 'page');
    expect(labsTab).toHaveFocus();
    expect(source.getPatientRecord).toHaveBeenCalledTimes(1);
    expect(document.title).toBe('Angel Luettgen · Labs · FHIR Patient Timeline');
  });

  it('moves focus to the main content when leaving the record', async () => {
    serveSource();
    const user = userEvent.setup();
    renderApp('/patients/p1/labs');
    await user.click(await screen.findByRole('link', { name: '← Back to patients' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Patients' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('works out the summary and timeline once, shared by every section', async () => {
    serveSource();
    vi.mocked(summarizeRecord).mockClear();
    vi.mocked(buildTimeline).mockClear();
    const user = userEvent.setup();
    renderApp('/patients/p1');
    await screen.findByRole('region', { name: 'Needs attention' });
    const sections = screen.getByRole('navigation', { name: 'Record sections' });
    await user.click(within(sections).getByRole('link', { name: 'Timeline' }));
    await screen.findByRole('heading', { name: 'Timeline' });
    expect(summarizeRecord).toHaveBeenCalledTimes(1);
    expect(buildTimeline).toHaveBeenCalledTimes(1);
  });

  it('links the out-of-range card to the Labs tab', async () => {
    serveSource();
    renderApp('/patients/p1');
    expect(await screen.findByRole('link', { name: '1 of 1' })).toHaveAttribute(
      'href',
      '/patients/p1/labs',
    );
  });

  it('summarises an empty record without errors', async () => {
    serveSource({ getPatientRecord: vi.fn(async () => EMPTY_RECORD) });
    renderApp('/patients/p1');
    const summary = await screen.findByRole('list', { name: 'Record summary' });
    expect(
      within(summary)
        .getAllByRole('listitem')
        .map((card) => card.textContent),
    ).toEqual([
      'Active conditions0',
      'Active medications0',
      'Latest results out of rangeNone of 0',
      'Latest activityNo activity recorded',
    ]);
  });

  it('shows one not-found error for a tab of an unknown patient', async () => {
    serveSource({
      getPatientRecord: vi.fn(async () => {
        throw new DataSourceError('not-found', 'nope');
      }),
    });
    renderApp('/patients/ghost/labs');
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Not found');
    expect(
      within(alert).getByRole('link', { name: 'Return to the patient list' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('shows Page not found for an unknown tab', async () => {
    serveSource();
    renderApp('/patients/p1/nonsense');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Page not found' }),
    ).toBeInTheDocument();
  });
});
