// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LabsTable } from '../src/components/LabsTable';
import { LabTrends } from '../src/components/LabTrends';
import { MedicationsList } from '../src/components/MedicationsList';
import { PatientList } from '../src/components/PatientList';
import { Timeline, TIMELINE_PAGE_SIZE } from '../src/components/Timeline';
import { DataSourceProvider } from '../src/data/DataSourceProvider';
import { DataSourceError, type DataSource } from '../src/data/source';
import { buildTimeline } from '../src/domain/timeline';
import type { LabResult, PatientRecord, PatientSummary } from '../src/domain/types';
import { PatientLayout } from '../src/pages/PatientLayout';
import { PatientListPage } from '../src/pages/PatientListPage';
import { HistoryTab } from '../src/pages/tabs/HistoryTab';
import { OverviewTab } from '../src/pages/tabs/OverviewTab';

afterEach(cleanup);

const TODAY = new Date(2026, 11, 5);

const PATIENTS: PatientSummary[] = [
  {
    id: 'p1',
    name: 'Angel Luettgen',
    birthDate: '1974-04-15',
    gender: 'female',
    activeConditionCount: 9,
  },
  {
    id: 'p2',
    name: 'Benton Crooks',
    birthDate: '1945-09-28',
    gender: 'male',
    activeConditionCount: 15,
  },
  { id: 'p3', name: 'Corie Jast', birthDate: null, gender: 'unknown', activeConditionCount: null },
];

function glucose(id: string, value: number, effective: string): LabResult {
  return {
    id,
    concept: { display: 'Glucose', system: 'http://loinc.org', code: '2345-7' },
    effective,
    quantity: { value, unit: 'mg/dL', unitCode: 'mg/dL', comparator: null },
    valueText: null,
    referenceRanges: [],
    reportedFlag: null,
  };
}

const RECORD: PatientRecord = {
  patient: PATIENTS[0],
  conditions: [
    {
      id: 'c1',
      concept: {
        display: 'Diabetes mellitus type 2',
        system: 'http://snomed.info/sct',
        code: '44054006',
      },
      clinicalStatus: 'active',
      isActive: true,
      onset: '2010-01-01T00:00:00Z',
      abatement: null,
      recorded: null,
    },
    {
      id: 'c2',
      concept: { display: 'Viral sinusitis', system: 'http://snomed.info/sct', code: '444814009' },
      clinicalStatus: 'resolved',
      isActive: false,
      onset: '2015-03-01',
      abatement: '2015-03-20',
      recorded: null,
    },
  ],
  medications: [
    {
      id: 'm1',
      concept: { display: 'Metformin 500 MG', system: null, code: null },
      status: 'active',
      startedOn: '2010-02-01',
      lastPrescribedOn: '2024-02-01',
      endedOn: null,
      requestCount: 5,
      dosage: null,
    },
  ],
  labs: [
    glucose('g-new', 150, '2024-06-01'),
    glucose('g-old', 85, '2020-06-01'),
    {
      id: 'u1',
      concept: { display: 'Urine color', system: 'http://loinc.org', code: '5778-6' },
      effective: '2024-06-01',
      quantity: null,
      valueText: 'Yellow',
      referenceRanges: [],
      reportedFlag: null,
    },
  ],
  truncatedSections: [],
};

function fakeSource(overrides: Partial<DataSource> = {}): DataSource {
  return {
    id: 'bundled',
    label: 'Test source',
    description: 'Fake patients for tests.',
    recordBadge: 'Synthetic patient',
    listPatients: vi.fn(async () => PATIENTS),
    getPatientRecord: vi.fn(async () => RECORD),
    ...overrides,
  };
}

function renderAt(path: string, source: DataSource) {
  return render(
    <DataSourceProvider source={source}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<PatientListPage />} />
          <Route path="/patients/:patientId" element={<PatientLayout />}>
            <Route index element={<OverviewTab />} />
            <Route path="history" element={<HistoryTab />} />
          </Route>
        </Routes>
      </MemoryRouter>
    </DataSourceProvider>,
  );
}

describe('PatientList', () => {
  it('shows age, gender and active conditions, with placeholders for missing values', () => {
    render(
      <MemoryRouter>
        <PatientList patients={PATIENTS} today={TODAY} />
      </MemoryRouter>,
    );
    const row = screen.getByRole('row', { name: /Benton Crooks/ });
    expect(within(row).getByText('81')).toBeInTheDocument();
    expect(within(row).getByText('Male')).toBeInTheDocument();
    expect(within(row).getByText('15')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Benton Crooks' })).toHaveAttribute(
      'href',
      '/patients/p2',
    );

    const unknownRow = screen.getByRole('row', { name: /Corie Jast/ });
    expect(within(unknownRow).getAllByText(/Unknown|Not available/)).toHaveLength(3);
  });

  it('filters by name, case-insensitively, and announces the count', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <PatientList patients={PATIENTS} today={TODAY} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('3 patients');
    await user.type(screen.getByLabelText('Search patients by name'), 'CROOKS');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('1 of 3 patients match "CROOKS"');

    await user.clear(screen.getByLabelText('Search patients by name'));
    await user.type(screen.getByLabelText('Search patients by name'), 'zzz');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText(/No patients match your search/)).toBeInTheDocument();
  });

  it('explains an empty source', () => {
    render(<PatientList patients={[]} />);
    expect(screen.getByText(/No patients are available/)).toBeInTheDocument();
  });
});

describe('PatientListPage', () => {
  it('shows loading, then the list', async () => {
    renderAt('/', fakeSource());
    expect(screen.getByRole('status')).toHaveTextContent('Loading patients');
    expect(await screen.findByRole('link', { name: 'Angel Luettgen' })).toBeInTheDocument();
  });

  it('shows an error with a working retry', async () => {
    const listPatients = vi
      .fn<DataSource['listPatients']>()
      .mockRejectedValueOnce(new DataSourceError('network', 'down'))
      .mockResolvedValueOnce(PATIENTS);
    const user = userEvent.setup();
    renderAt('/', fakeSource({ listPatients }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load data');
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Angel Luettgen' })).toBeInTheDocument();
    expect(listPatients).toHaveBeenCalledTimes(2);
  });
});

describe('PatientLayout', () => {
  it('renders the header, and grouped conditions and medications on History', async () => {
    const source = fakeSource();
    renderAt('/patients/p1/history', source);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Angel Luettgen' }),
    ).toBeInTheDocument();
    expect(source.getPatientRecord).toHaveBeenCalledWith('p1', expect.any(AbortSignal));
    expect(screen.getByText('Synthetic patient')).toBeInTheDocument();

    const conditions = screen.getByRole('region', { name: 'Conditions' });
    expect(within(conditions).getByRole('heading', { name: 'Active (1)' })).toBeInTheDocument();
    expect(within(conditions).getByText('Diabetes mellitus type 2')).toBeInTheDocument();
    expect(within(conditions).getByText(/Resolved 20 Mar 2015/)).toBeInTheDocument();
    expect(within(conditions).getAllByText('SNOMED CT code', { exact: false })).toHaveLength(2);
    expect(
      within(conditions).getByRole('heading', { name: 'Resolved or inactive (1)' }),
    ).toBeInTheDocument();
    const resolvedToggle = within(conditions).getByText('Show 1').closest('details');
    expect(resolvedToggle).not.toHaveAttribute('open');
    expect(within(conditions).getByText('44054006')).toBeInTheDocument();

    const medications = screen.getByRole('region', { name: 'Medications' });
    expect(
      within(medications).getByText(/Started 1 Feb 2010 · Last prescribed 1 Feb 2024/),
    ).toBeInTheDocument();
    expect(within(medications).getByRole('heading', { name: 'Stopped (0)' })).toBeInTheDocument();
    expect(within(medications).queryByText(/Status unknown/)).not.toBeInTheDocument();
  });

  it('shows not-found errors with a way back', async () => {
    renderAt(
      '/patients/missing',
      fakeSource({
        getPatientRecord: vi.fn(async () => {
          throw new DataSourceError('not-found', 'nope');
        }),
      }),
    );
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Not found');
    expect(
      within(alert).getByRole('link', { name: 'Return to the patient list' }),
    ).toBeInTheDocument();
    expect(within(alert).queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });
});

describe('LabsTable', () => {
  it('shows only the latest result per test, grouped and flagged with text', () => {
    render(<LabsTable labs={RECORD.labs} patient={RECORD.patient} />);
    const outOfRange = screen.getByRole('region', {
      name: 'Out of range results table, scrollable',
    });
    const outRows = within(outOfRange).getAllByRole('row').slice(1);
    expect(outRows).toHaveLength(1);
    expect(within(outRows[0]).getByRole('rowheader')).toHaveTextContent('Glucose');
    expect(outRows[0]).toHaveTextContent('150 mg/dL');
    expect(outRows[0]).toHaveTextContent('70–99 mg/dL (illustrative)');
    expect(within(outRows[0]).getByText('High')).toBeInTheDocument();
    expect(outRows[0]).not.toHaveTextContent('85 mg/dL');

    const unchecked = screen.getByRole('region', {
      name: "Can't be checked results table, scrollable",
    });
    const uncheckedRows = within(unchecked).getAllByRole('row').slice(1);
    expect(uncheckedRows).toHaveLength(1);
    expect(uncheckedRows[0]).toHaveTextContent('Yellow');
    expect(uncheckedRows[0]).toHaveTextContent('result is not a plain number');
    expect(screen.queryByRole('heading', { name: /In range/ })).not.toBeInTheDocument();
  });

  it('makes each table region focusable and explains illustrative ranges', () => {
    render(<LabsTable labs={RECORD.labs} patient={RECORD.patient} />);
    for (const region of screen.getAllByRole('region', { name: /results table, scrollable/ })) {
      expect(region).toHaveAttribute('tabindex', '0');
    }
    expect(screen.getByText(/not for clinical use/)).toBeInTheDocument();
  });

  it('summarises flags and can show only out-of-range results', async () => {
    const user = userEvent.setup();
    render(<LabsTable labs={RECORD.labs} patient={RECORD.patient} />);
    expect(screen.getByText('2 tests: 1 high, 1 not evaluated')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Show only out-of-range results (high or low)'));
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('Glucose');
    expect(screen.queryByText(/Can't be checked/)).not.toBeInTheDocument();
  });

  it('says so when the filter leaves nothing', async () => {
    const user = userEvent.setup();
    render(<LabsTable labs={RECORD.labs.slice(1)} patient={RECORD.patient} />);
    await user.click(screen.getByLabelText(/Show only out-of-range/));
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(
      screen.getByText('No results are out of range. Clear the filter to see all 2 tests.'),
    ).toBeInTheDocument();
  });

  it('has an empty state', () => {
    render(<LabsTable labs={[]} patient={RECORD.patient} />);
    expect(screen.getByText('No lab results recorded.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });
});

describe('MedicationsList', () => {
  it('shows the unknown-status group only when needed, and explicit end dates', () => {
    render(
      <MedicationsList
        medications={[
          { ...RECORD.medications[0], id: 'a', status: 'unknown' },
          {
            ...RECORD.medications[0],
            id: 'b',
            status: 'stopped',
            endedOn: '2016-03-01',
            requestCount: 1,
          },
        ]}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Status unknown (1)' })).toBeInTheDocument();
    expect(screen.getByText(/Ended 1 Mar 2016/)).toBeInTheDocument();
    expect(screen.getByText('No active medications.')).toBeInTheDocument();
  });
});

describe('LabTrends', () => {
  it('offers a table with the same data as the chart', async () => {
    const user = userEvent.setup();
    render(
      <LabTrends
        labs={RECORD.labs}
        patient={RECORD.patient}
        selectedKey={null}
        onSelect={() => {}}
      />,
    );
    expect(screen.getByLabelText('Lab test')).toHaveDisplayValue('Glucose (2 results)');
    expect(
      screen.getByText(
        'Glucose: 2 results from 1 Jun 2020 to 1 Jun 2024, ranging 85 mg/dL to 150 mg/dL. Latest 150 mg/dL (High).',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Shaded band: reference range 70–99 mg\/dL \(illustrative\)/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'View as table' }));
    const table = screen.getByRole('table', { name: 'Glucose results, oldest first' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      '1 Jun 202085 mg/dL✓Normal',
      '1 Jun 2024150 mg/dL▲High',
    ]);
    expect(screen.getByRole('button', { name: 'View as chart' })).toBeInTheDocument();
  });

  it('explains when nothing can be charted', () => {
    render(
      <LabTrends
        labs={RECORD.labs.slice(1)}
        patient={RECORD.patient}
        selectedKey={null}
        onSelect={() => {}}
      />,
    );
    expect(
      screen.getByText('No lab test has 2 or more numeric results to chart.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'View as table' })).not.toBeInTheDocument();
  });
});

describe('Timeline', () => {
  const manyConditions = Array.from({ length: TIMELINE_PAGE_SIZE + 5 }, (_, index) => ({
    ...RECORD.conditions[0],
    id: `c${index}`,
    concept: { ...RECORD.conditions[0].concept, display: `Condition ${index}` },
    onset: `${1990 + index}-01-01`,
  }));

  it('filters by type and announces the count', async () => {
    const user = userEvent.setup();
    render(<Timeline events={buildTimeline(RECORD)} />);
    expect(screen.getByRole('status')).toHaveTextContent('Showing 6 of 6 events, newest first');
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('1 Jun 2024');

    await user.click(screen.getByLabelText('Lab results (2)'));
    await user.click(screen.getByLabelText('Medications (1)'));
    expect(screen.getByRole('status')).toHaveTextContent('Showing 3 of 3 events');
    expect(screen.queryByText(/Lab results:/)).not.toBeInTheDocument();

    await user.click(screen.getByLabelText('Conditions (3)'));
    expect(screen.getByRole('status')).toHaveTextContent('No events match the selected types.');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  it('pages long records and moves focus to the first new event', async () => {
    const user = userEvent.setup();
    render(
      <Timeline
        events={buildTimeline({ ...RECORD, conditions: manyConditions, medications: [], labs: [] })}
      />,
    );
    const list = screen.getByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(TIMELINE_PAGE_SIZE);
    await user.click(screen.getByRole('button', { name: 'Show 5 more events' }));
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(TIMELINE_PAGE_SIZE + 5);
    expect(items[TIMELINE_PAGE_SIZE]).toHaveFocus();
    expect(screen.queryByRole('button', { name: /more events/ })).not.toBeInTheDocument();
  });

  it('returns to the first page when the type filter changes', async () => {
    const user = userEvent.setup();
    render(
      <Timeline events={buildTimeline({ ...RECORD, conditions: manyConditions, labs: [] })} />,
    );
    await user.click(screen.getByRole('button', { name: /more events/ }));
    await user.click(screen.getByLabelText('Medications (1)'));
    expect(within(screen.getByRole('list')).getAllByRole('listitem')).toHaveLength(
      TIMELINE_PAGE_SIZE,
    );
  });

  it('has an empty state', () => {
    render(
      <Timeline events={buildTimeline({ ...RECORD, conditions: [], medications: [], labs: [] })} />,
    );
    expect(screen.getByText('No dated events recorded.')).toBeInTheDocument();
  });
});
