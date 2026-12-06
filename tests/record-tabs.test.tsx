// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation, useNavigationType } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import type { DataSource } from '../src/data/source';
import { DATA_SOURCES } from '../src/data/sources';
import type { ConditionItem, LabResult, PatientRecord } from '../src/domain/types';

const LDL = 'Cholesterol in LDL [Mass/volume] in Serum or Plasma by Direct assay';
const LDL_KEY = encodeURIComponent('http://loinc.org|18262-6');
const GLUCOSE_KEY = encodeURIComponent('http://loinc.org|2345-7');

function numeric(
  id: string,
  code: string,
  display: string,
  value: number,
  unit: string,
  effective: string,
): LabResult {
  return {
    id,
    concept: { display, system: 'http://loinc.org', code },
    effective,
    quantity: { value, unit, unitCode: unit, comparator: null },
    valueText: null,
    referenceRanges: [],
    reportedFlag: null,
  };
}

function condition(id: string, display: string, onset: string, isActive = true): ConditionItem {
  return {
    id,
    concept: { display, system: null, code: null },
    clinicalStatus: isActive ? 'active' : 'resolved',
    isActive,
    onset,
    abatement: null,
    recorded: null,
  };
}

const RECORD: PatientRecord = {
  patient: {
    id: 'p1',
    name: 'Angel Luettgen',
    birthDate: '1974-04-15',
    gender: 'female',
    activeConditionCount: 2,
  },
  conditions: [
    condition('c1', 'Hyperlipidemia (disorder)', '2016-04-25'),
    condition('c2', 'Stress (finding)', '2010-01-01'),
  ],
  medications: [
    {
      id: 'm1',
      concept: { display: 'Simvastatin 10 MG Oral Tablet', system: null, code: null },
      status: 'active',
      startedOn: '2016-05-16',
      lastPrescribedOn: '2026-05-24',
      endedOn: null,
      requestCount: 5,
      dosage: null,
    },
  ],
  // Newest first, as buildPatientRecord returns them.
  labs: [
    numeric('l1', '18262-6', LDL, 144, 'mg/dL', '2026-05-24'),
    numeric('g1', '2345-7', 'Glucose [Mass/volume] in Serum or Plasma', 80, 'mg/dL', '2026-05-24'),
    numeric('x1', 'X-1', 'Mystery analyte', 5, 'U/L', '2026-05-24'),
    {
      id: 'u1',
      concept: { display: 'Color of Urine', system: 'http://loinc.org', code: '5778-6' },
      effective: '2026-05-24',
      quantity: null,
      valueText: 'Yellow',
      referenceRanges: [],
      reportedFlag: null,
    },
    numeric('g2', '2345-7', 'Glucose [Mass/volume] in Serum or Plasma', 85, 'mg/dL', '2025-01-01'),
    numeric('l2', '18262-6', LDL, 120, 'mg/dL', '2024-01-01'),
    numeric('l3', '18262-6', LDL, 90, 'mg/dL', '2022-01-01'),
  ],
  truncatedSections: [],
};

const original = DATA_SOURCES.bundled;
afterEach(() => {
  cleanup();
  DATA_SOURCES.bundled = original;
});

function serveRecord(record: PatientRecord) {
  const source: DataSource = {
    id: 'bundled',
    label: 'Test source',
    description: 'Fake patients for tests.',
    recordBadge: 'Synthetic patient',
    listPatients: vi.fn(async () => [record.patient]),
    getPatientRecord: vi.fn(async () => record),
  };
  DATA_SOURCES.bundled = source;
}

function LocationProbe() {
  const location = useLocation();
  return (
    <output data-testid="location">
      {location.pathname}
      {location.search} {useNavigationType()}
    </output>
  );
}

const renderApp = (path: string, record: PatientRecord = RECORD) => {
  serveRecord(record);
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
      <LocationProbe />
    </MemoryRouter>,
  );
};

describe('Overview tab', () => {
  it('leads with out-of-range results, each with a sparkline and a link to its trend', async () => {
    renderApp('/patients/p1');
    const attention = await screen.findByRole('region', { name: 'Needs attention' });
    expect(attention).toHaveTextContent('Cholesterol in LDL');
    expect(attention).toHaveTextContent('144 mg/dL');
    expect(within(attention).getByText('High')).toBeInTheDocument();
    expect(
      within(attention).getByRole('img', { name: 'Cholesterol in LDL trend: 3 results' }),
    ).toBeInTheDocument();
    expect(
      within(attention).getByRole('link', { name: 'View trend for Cholesterol in LDL' }),
    ).toHaveAttribute('href', `/patients/p1/trends?test=${LDL_KEY}`);
    expect(attention).not.toHaveTextContent('Glucose');
  });

  it('moves focus to the main content when a link inside a section opens another section', async () => {
    const user = userEvent.setup();
    renderApp('/patients/p1');
    const attention = await screen.findByRole('region', { name: 'Needs attention' });
    await user.click(within(attention).getByRole('link', { name: /View trend/ }));
    expect(await screen.findByLabelText('Lab test')).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveFocus();
  });

  it('only draws a trend that ends at the flagged result, and says why there is none', async () => {
    renderApp('/patients/p1', {
      ...RECORD,
      labs: [
        // Flagged latest LDL has no date, so the chart (dated results only) would end elsewhere.
        { ...numeric('l0', '18262-6', LDL, 160, 'mg/dL', '2026-05-24'), effective: null },
        ...RECORD.labs,
        numeric('c1', '2160-0', 'Creatinine', 3.2, 'mg/dL', '2026-05-24'),
        numeric('c2', '2160-0', 'Creatinine', 270, 'umol/L', '2025-05-24'),
      ],
    });
    const attention = await screen.findByRole('region', { name: 'Needs attention' });
    expect(within(attention).queryByRole('img')).not.toBeInTheDocument();
    const items = within(attention).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Too few comparable results to chart');
    expect(items[1]).toHaveTextContent('Too few comparable results to chart');
  });

  it('leaves out the start date of a diagnosis that has none', async () => {
    renderApp('/patients/p1', {
      ...RECORD,
      conditions: [{ ...condition('c9', 'Asthma (disorder)', ''), onset: null }],
    });
    const current = await screen.findByRole('region', { name: 'Current problems and medications' });
    expect(current).toHaveTextContent('Asthma (disorder)');
    expect(current).not.toHaveTextContent('Since');
  });

  it('says how many results were checked when none is out of range', async () => {
    renderApp('/patients/p1', {
      ...RECORD,
      labs: RECORD.labs.filter((lab) => lab.id.startsWith('g')),
    });
    const attention = await screen.findByRole('region', { name: 'Needs attention' });
    expect(attention).toHaveTextContent('No latest results are out of range (1 checked).');
  });

  it('shows the 5 newest events and current problems, with links to the full sections', async () => {
    renderApp('/patients/p1');
    const recent = await screen.findByRole('region', { name: 'Recent activity' });
    expect(within(recent).getAllByRole('listitem')).toHaveLength(5);
    expect(within(recent).getByRole('link', { name: 'See full timeline' })).toHaveAttribute(
      'href',
      '/patients/p1/timeline',
    );
    const current = screen.getByRole('region', { name: 'Current problems and medications' });
    expect(current).toHaveTextContent('Hyperlipidemia (disorder)');
    expect(current).toHaveTextContent('Simvastatin 10 MG Oral Tablet');
    expect(current).not.toHaveTextContent('Stress (finding)');
    expect(within(current).getByRole('link', { name: 'See full history' })).toHaveAttribute(
      'href',
      '/patients/p1/history',
    );
  });

  it('never loads the chart library', async () => {
    renderApp('/patients/p1');
    await screen.findByRole('region', { name: 'Needs attention' });
    expect(document.querySelector('figure')).toBeNull();
    for (const file of ['NeedsAttention', 'RecentActivity', 'Sparkline', 'CurrentCare']) {
      const code = readFileSync(`src/components/${file}.tsx`, 'utf8');
      expect(code).not.toMatch(/LabTrendChart|LabTrends'|recharts/);
    }
    expect(readFileSync('src/pages/tabs/OverviewTab.tsx', 'utf8')).not.toMatch(
      /LabTrendChart|LabTrends'|recharts/,
    );
  });
});

describe('Labs tab', () => {
  it('groups results: out of range, in range, then folded-away results that cannot be checked', async () => {
    renderApp('/patients/p1/labs');
    expect(await screen.findByRole('heading', { name: 'Out of range (1)' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'In range (1)' })).toBeInTheDocument();
    // A heading inside <summary> loses its heading role, so it sits outside the toggle.
    const cannotHeading = screen.getByRole('heading', { name: "Can't be checked (2)" });
    expect(cannotHeading.closest('summary')).toBeNull();
    const cannot = screen
      .getByRole('region', { name: "Can't be checked (2)" })
      .querySelector('details');
    expect(cannot).not.toHaveAttribute('open');
    const reasons = within(cannot as HTMLElement).getByRole('list', { name: 'Why' });
    expect(
      within(reasons)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['no reference range available: 1 test', 'result is not a plain number: 1 test']);
    const mysteryRow = within(cannot as HTMLElement).getByRole('row', { name: /Mystery analyte/ });
    expect(mysteryRow).toHaveTextContent('no reference range available');
  });

  it('links each charted test to its trend by its short name', async () => {
    renderApp('/patients/p1/labs');
    const ldl = await screen.findByRole('link', { name: 'Cholesterol in LDL' });
    expect(ldl).toHaveAttribute('href', `/patients/p1/trends?test=${LDL_KEY}`);
    expect(ldl).toHaveAttribute('title', LDL);
    // One result only: nothing to chart, so no link.
    expect(screen.queryByRole('link', { name: 'Mystery analyte' })).not.toBeInTheDocument();
  });
});

describe('Trends tab', () => {
  it('opens the test named in the address', async () => {
    renderApp(`/patients/p1/trends?test=${GLUCOSE_KEY}`);
    expect(await screen.findByLabelText('Lab test')).toHaveDisplayValue('Glucose (2 results)');
  });

  it('records the chosen test in the address without adding history', async () => {
    const user = userEvent.setup();
    renderApp(`/patients/p1/trends?test=${GLUCOSE_KEY}`);
    await user.selectOptions(
      await screen.findByLabelText('Lab test'),
      'Cholesterol in LDL (3 results)',
    );
    expect(screen.getByTestId('location')).toHaveTextContent(
      `/patients/p1/trends?test=${LDL_KEY} REPLACE`,
    );
  });

  it('falls back to the default test for an unknown one, leaving the address alone', async () => {
    renderApp('/patients/p1/trends?test=garbage');
    expect(await screen.findByLabelText('Lab test')).toHaveDisplayValue(
      'Cholesterol in LDL (3 results)',
    );
    expect(screen.getByTestId('location')).toHaveTextContent(
      '/patients/p1/trends?test=garbage POP',
    );
  });
});

describe('History tab', () => {
  it('groups conditions by their SNOMED tag, untagged ones as diagnoses', async () => {
    renderApp('/patients/p1/history', {
      ...RECORD,
      conditions: [...RECORD.conditions, condition('c3', 'Diabetes', '2012-01-01')],
    });
    const diagnoses = await screen.findByRole('region', { name: 'Diagnoses (disorders)' });
    expect(diagnoses).toHaveTextContent('Hyperlipidemia (disorder)');
    expect(diagnoses).toHaveTextContent('Diabetes');
    expect(diagnoses).not.toHaveTextContent('Stress');
    const findings = screen.getByRole('region', { name: 'Findings and situations' });
    expect(findings).toHaveTextContent('Stress (finding)');
    const resolved = within(diagnoses).getByRole('heading', { name: 'Resolved or inactive (0)' });
    expect(resolved.closest('summary')).toBeNull();
  });

  it('leaves out a group with nothing in it', async () => {
    renderApp('/patients/p1/history', { ...RECORD, conditions: [RECORD.conditions[0]] });
    await screen.findByRole('region', { name: 'Diagnoses (disorders)' });
    expect(
      screen.queryByRole('region', { name: 'Findings and situations' }),
    ).not.toBeInTheDocument();
  });
});
