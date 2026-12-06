// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { DataSourceError, type DataSource } from '../src/data/source';
import { DATA_SOURCES } from '../src/data/sources';
import type { PatientSummary } from '../src/domain/types';

const patient = (id: string, name: string): PatientSummary => ({
  id,
  name,
  birthDate: '1980-01-01',
  gender: 'female',
  activeConditionCount: null,
});
const LOADED = [patient('p1', 'Ana Live'), patient('p2', 'Zelda Loaded')];
const ON_SERVER = [patient('p2', 'Zelda Loaded'), patient('p9', 'Zed Server')];

const originalHapi = DATA_SOURCES.hapi;
const originalBundled = DATA_SOURCES.bundled;
afterEach(() => {
  cleanup();
  DATA_SOURCES.hapi = originalHapi;
  DATA_SOURCES.bundled = originalBundled;
});

function serveLive(searchPatients: DataSource['searchPatients']) {
  const source: DataSource = {
    id: 'hapi',
    label: 'Live test source',
    description: 'Fake live patients.',
    recordBadge: 'Public test record',
    listPatients: vi.fn(async () => LOADED),
    getPatientRecord: vi.fn(async () => ({
      patient: LOADED[0],
      conditions: [],
      medications: [],
      labs: [],
      truncatedSections: [],
    })),
    searchPatients,
  };
  DATA_SOURCES.hapi = source;
  return source;
}

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

describe('patient search on a source that can search its server', () => {
  it('searches the whole server once typing pauses, showing loaded matches meanwhile', async () => {
    const search = vi.fn(async () => ON_SERVER);
    serveLive(search);
    const user = userEvent.setup();
    renderAt('/live');
    const box = await screen.findByRole('searchbox', { name: 'Search patients by name' });
    await user.type(box, 'ze');
    // Straight away: the loaded match, and a note that the server is being searched.
    expect(screen.getByRole('link', { name: 'Zelda Loaded' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Searching the server');
    expect(await screen.findByRole('link', { name: 'Zed Server' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('2 patients on the server match "ze"');
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith('ze', expect.any(AbortSignal));
  });

  it('does not ask the server about a single letter', async () => {
    const search = vi.fn(async () => ON_SERVER);
    serveLive(search);
    const user = userEvent.setup();
    renderAt('/live');
    await user.type(await screen.findByRole('searchbox'), 'z');
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(search).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('1 of 2 patients match "z"');
  });

  it('falls back to the loaded patients when the server search fails, and can retry', async () => {
    const search = vi
      .fn<NonNullable<DataSource['searchPatients']>>()
      .mockRejectedValueOnce(new DataSourceError('unavailable', 'down'))
      .mockResolvedValue(ON_SERVER);
    serveLive(search);
    const user = userEvent.setup();
    renderAt('/live');
    await user.type(await screen.findByRole('searchbox'), 'ze');
    expect(await screen.findByText(/Couldn't search the server/)).toHaveTextContent(
      'Showing matches among the 2 loaded patients.',
    );
    expect(screen.getByRole('link', { name: 'Zelda Loaded' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Zed Server' })).toBeInTheDocument();
  });

  it('the side panel searches the server too', async () => {
    serveLive(vi.fn(async () => ON_SERVER));
    const user = userEvent.setup();
    renderAt('/live/patients/p1/labs');
    const panel = await screen.findByRole('navigation', { name: 'Patients' });
    await user.type(within(panel).getByRole('searchbox', { name: 'Find a patient' }), 'ze');
    expect(await within(panel).findByRole('link', { name: /Zed Server/ })).toHaveAttribute(
      'href',
      '/live/patients/p9/labs',
    );
  });
});

describe('patient search on a source without server search', () => {
  it('filters the loaded list only and never mentions a server', async () => {
    DATA_SOURCES.bundled = {
      ...serveLive(undefined),
      id: 'bundled',
      label: 'Test bundled source',
      searchPatients: undefined,
    };
    const user = userEvent.setup();
    renderAt('/');
    await user.type(await screen.findByRole('searchbox'), 'an');
    await new Promise((resolve) => setTimeout(resolve, 600));
    expect(screen.getByRole('status')).not.toHaveTextContent(/server/i);
  });
});
