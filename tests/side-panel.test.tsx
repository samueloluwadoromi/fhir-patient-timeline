// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { SIDE_PANEL_STORAGE_KEY } from '../src/components/PatientSidePanel';
import { DataSourceError, type DataSource } from '../src/data/source';
import { DATA_SOURCES } from '../src/data/sources';
import type { PatientRecord, PatientSummary } from '../src/domain/types';

const PATIENTS: PatientSummary[] = [
  {
    id: 'p1',
    name: 'Angel Luettgen',
    birthDate: '1974-04-15',
    gender: 'female',
    activeConditionCount: 1,
  },
  {
    id: 'p2',
    name: 'Benton Crooks',
    birthDate: '1945-09-28',
    gender: 'male',
    activeConditionCount: 2,
  },
];

const recordFor = (patient: PatientSummary): PatientRecord => ({
  patient,
  conditions: [],
  medications: [],
  labs: [],
  truncatedSections: [],
});

const original = DATA_SOURCES.bundled;
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  DATA_SOURCES.bundled = original;
});

function serve(overrides: Partial<DataSource> = {}) {
  DATA_SOURCES.bundled = {
    id: 'bundled',
    label: 'Test source',
    description: 'Fake patients for tests.',
    recordBadge: 'Synthetic patient',
    listPatients: vi.fn(async () => PATIENTS),
    getPatientRecord: vi.fn(async (id: string) =>
      recordFor(PATIENTS.find((patient) => patient.id === id) ?? PATIENTS[0]),
    ),
    ...overrides,
  };
}

const renderApp = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

describe('PatientSidePanel', () => {
  it('lists patients, marks the current one and keeps the current section when switching', async () => {
    serve();
    const user = userEvent.setup();
    renderApp('/patients/p1/labs');
    const panel = await screen.findByRole('navigation', { name: 'Patients' });
    const current = await within(panel).findByRole('link', { name: /Angel Luettgen/ });
    expect(current).toHaveAttribute('aria-current', 'page');
    const other = within(panel).getByRole('link', { name: /Benton Crooks/ });
    expect(other).toHaveAttribute('href', '/patients/p2/labs');
    expect(other).not.toHaveAttribute('aria-current');

    await user.click(other);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Benton Crooks' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('filters by name', async () => {
    serve();
    const user = userEvent.setup();
    renderApp('/patients/p1');
    const panel = await screen.findByRole('navigation', { name: 'Patients' });
    await user.type(within(panel).getByRole('searchbox', { name: 'Find a patient' }), 'ben');
    expect(within(panel).getAllByRole('link')).toHaveLength(1);
    expect(within(panel).getByRole('link', { name: /Benton Crooks/ })).toBeInTheDocument();
  });

  it('can be hidden and shown, and remembers the choice', async () => {
    serve();
    const user = userEvent.setup();
    const { unmount } = renderApp('/patients/p1');
    const toggle = await screen.findByRole('button', { name: 'Hide patient list' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(toggle);
    const show = screen.getByRole('button', { name: 'Show patient list' });
    expect(show).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: /Benton Crooks/ })).not.toBeInTheDocument();
    expect(localStorage.getItem(SIDE_PANEL_STORAGE_KEY)).toBe('closed');

    unmount();
    renderApp('/patients/p1');
    expect(await screen.findByRole('button', { name: 'Show patient list' })).toBeInTheDocument();
  });

  it('still works when the browser blocks storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    serve();
    const user = userEvent.setup();
    renderApp('/patients/p1');
    await user.click(await screen.findByRole('button', { name: 'Hide patient list' }));
    expect(screen.getByRole('button', { name: 'Show patient list' })).toBeInTheDocument();
  });

  it('shows its own error without blocking the record', async () => {
    serve({
      listPatients: vi.fn(async () => {
        throw new DataSourceError('unavailable', 'down');
      }),
    });
    renderApp('/patients/p1');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Angel Luettgen' }),
    ).toBeInTheDocument();
    const panel = screen.getByRole('navigation', { name: 'Patients' });
    expect(await within(panel).findByText("Couldn't load the patient list.")).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('is not shown on the patient list page', async () => {
    serve();
    renderApp('/');
    await screen.findByRole('heading', { level: 1, name: 'Patients' });
    expect(screen.queryByRole('navigation', { name: 'Patients' })).not.toBeInTheDocument();
  });
});
