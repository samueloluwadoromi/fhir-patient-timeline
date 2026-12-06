import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';

/**
 * Accessibility checks against the production build: axe (WCAG 2.2 A/AA plus best
 * practices) on every page state a user can reach, and the keyboard paths axe cannot see.
 * The network is sealed: bundled data comes from the local build, and live mode is
 * answered by fixtures, so the run never depends on the public test server.
 */

const AXE_TAGS = [
  'wcag2a',
  'wcag2aa',
  'wcag21a',
  'wcag21aa',
  'wcag22a',
  'wcag22aa',
  'best-practice',
];

async function expectNoAxeViolations(page: Page, pageState: string) {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  const violations = results.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact}): ${violation.help}\n    ` +
      violation.nodes.map((node) => node.target.join(' ')).join('\n    '),
  );
  expect(violations, `axe violations on ${pageState}`).toEqual([]);
}

/** Opens every <details> on the page so collapsed content is checked too. */
async function expandAllDetails(page: Page) {
  await page.locator('details').evaluateAll((elements) => {
    for (const element of elements) (element as HTMLDetailsElement).open = true;
  });
}

test.beforeEach(async ({ page }) => {
  // Anything not served by the local preview server is refused unless a test answers it.
  await page.route(/^https?:\/\/(?!localhost[:/])/, (route) => route.abort());
});

test.describe('bundled data', () => {
  test('patient list, including search with no matches', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { level: 1, name: 'Patients' })).toBeVisible();
    await expect(page.getByRole('main').getByRole('link').first()).toBeVisible();
    await expectNoAxeViolations(page, 'patient list');

    await page.getByRole('searchbox').fill('no patient has this name');
    await expect(page.getByText(/No patients match/)).toBeVisible();
    await expectNoAxeViolations(page, 'patient list, no search matches');
  });

  test('patient record: every section', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('main').getByRole('link').first().click();
    await expect(page.getByText('Synthetic patient')).toBeVisible();
    const sections = page.getByRole('navigation', { name: 'Record sections' });

    await expect(page.getByRole('region', { name: 'Needs attention' })).toBeVisible();
    await expectNoAxeViolations(page, 'record, Overview');

    await sections.getByRole('link', { name: 'Labs' }).click();
    await expandAllDetails(page);
    await expectNoAxeViolations(page, 'record, Labs, groups open');
    await page.getByRole('checkbox', { name: /Show only out-of-range/ }).check();
    await expectNoAxeViolations(page, 'record, Labs, out-of-range only');

    await sections.getByRole('link', { name: 'Trends' }).click();
    // The chart is a separately loaded chunk; check it once it has drawn.
    await expect(page.locator('figure .recharts-surface')).toBeVisible();
    await expectNoAxeViolations(page, 'record, Trends, chart');
    await page.getByRole('button', { name: 'View as table' }).click();
    await expectNoAxeViolations(page, 'record, Trends, table');

    await sections.getByRole('link', { name: 'Timeline' }).click();
    const moreEvents = page.getByRole('button', { name: /^Show \d+ more events$/ });
    if (await moreEvents.isVisible()) await moreEvents.click();
    await expandAllDetails(page);
    await expectNoAxeViolations(page, 'record, Timeline, all events, details open');

    await sections.getByRole('link', { name: 'History' }).click();
    await expandAllDetails(page);
    await expectNoAxeViolations(page, 'record, History, details open');
  });

  test('patient side panel, open and hidden', async ({ page, isMobile }) => {
    test.skip(isMobile, 'The side panel is a wide-screen feature.');
    await page.goto('./');
    await page.getByRole('main').getByRole('link').first().click();
    const panel = page.getByRole('navigation', { name: 'Patients' });
    await expect(panel.getByRole('link', { name: /.+/ }).first()).toBeVisible();
    await expect(panel.locator('[aria-current="page"]')).toHaveCount(1);
    await expectNoAxeViolations(page, 'record with side panel open');

    await panel.getByRole('button', { name: 'Hide patient list' }).click();
    await expect(panel.getByRole('button', { name: 'Show patient list' })).toBeVisible();
    await expectNoAxeViolations(page, 'record with side panel hidden');
  });

  test('page not found and unknown patient', async ({ page }) => {
    await page.goto('./#/no-such-page');
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    await expectNoAxeViolations(page, 'page not found');

    await page.goto('./#/patients/no-such-patient');
    await expect(page.getByRole('alert')).toContainText('Not found');
    await expectNoAxeViolations(page, 'unknown patient');
  });
});

const fhirJson = (route: Route, body: unknown, status = 200) =>
  route.fulfill({ status, contentType: 'application/fhir+json', body: JSON.stringify(body) });
const searchset = (resources: unknown[]) => ({
  resourceType: 'Bundle',
  type: 'searchset',
  entry: resources.map((resource) => ({ resource })),
});

const LIVE_PATIENT = {
  resourceType: 'Patient',
  id: 'live1',
  gender: 'female',
  birthDate: '1970-03-02',
};

const LONG_NAME = 'Maximiliana Wolfeschlegelsteinhausenbergerdorff-Featherstonehaugh-Cholmondeley';

async function answerLiveServer(page: Page, name = 'Test Person') {
  const patient = { ...LIVE_PATIENT, name: [{ text: name }] };
  await page.route('https://hapi.fhir.org/**', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname.endsWith('/Patient')) return fhirJson(route, searchset([patient]));
    if (pathname.endsWith('/Patient/live1')) return fhirJson(route, patient);
    if (pathname.endsWith('/Condition')) {
      return fhirJson(
        route,
        searchset([
          {
            resourceType: 'Condition',
            id: 'c1',
            clinicalStatus: { coding: [{ code: 'active' }] },
            code: { text: 'Hypertension' },
          },
        ]),
      );
    }
    if (pathname.endsWith('/Observation')) {
      return fhirJson(
        route,
        searchset(
          [
            ['2026-01-10', 92],
            ['2026-06-10', 131],
          ].map(([date, value], index) => ({
            resourceType: 'Observation',
            id: `o${index}`,
            status: 'final',
            category: [{ coding: [{ code: 'laboratory' }] }],
            code: { coding: [{ system: 'http://loinc.org', code: '2345-7', display: 'Glucose' }] },
            effectiveDateTime: date,
            valueQuantity: { value, unit: 'mg/dL', code: 'mg/dL' },
          })),
        ),
      );
    }
    return fhirJson(route, searchset([]));
  });
}

test.describe('live mode (server answered by fixtures)', () => {
  test('live list and record', async ({ page }) => {
    await answerLiveServer(page);
    await page.goto('./#/live');
    await expect(page.getByRole('link', { name: 'Test Person' })).toBeVisible();
    await expectNoAxeViolations(page, 'live patient list');

    await page.getByRole('searchbox').fill('te');
    await expect(page.getByRole('status')).toContainText('on the server match');
    await expectNoAxeViolations(page, 'live patient list, server search results');
    await page.getByRole('searchbox').fill('');

    await page.getByRole('main').getByRole('link', { name: 'Test Person' }).click();
    await expect(page.getByText('Public test record')).toBeVisible();
    await expect(page.getByRole('region', { name: 'Needs attention' })).toBeVisible();
    await expectNoAxeViolations(page, 'live record, Overview');

    const sections = page.getByRole('navigation', { name: 'Record sections' });
    await sections.getByRole('link', { name: 'Labs' }).click();
    await expandAllDetails(page);
    await expectNoAxeViolations(page, 'live record, Labs');

    await sections.getByRole('link', { name: 'Trends' }).click();
    await expect(page.locator('figure .recharts-surface')).toBeVisible();
    await expectNoAxeViolations(page, 'live record, Trends');
  });

  test('a very long name never makes the page scroll sideways', async ({ page }) => {
    await answerLiveServer(page, LONG_NAME);
    await page.goto('./#/live/patients/live1');
    await expect(page.getByRole('heading', { level: 1, name: LONG_NAME })).toBeVisible();
    for (const section of ['Overview', 'Labs', 'History']) {
      await page
        .getByRole('navigation', { name: 'Record sections' })
        .getByRole('link', { name: section })
        .click();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `sideways overflow on ${section}`).toBeLessThanOrEqual(0);
    }
  });

  test('live server down', async ({ page }) => {
    await page.route('https://hapi.fhir.org/**', (route) => route.fulfill({ status: 503 }));
    await page.goto('./#/live');
    await expect(page.getByRole('alert')).toContainText('The data source is unavailable');
    await expectNoAxeViolations(page, 'live server error');
  });
});

test.describe('keyboard and focus', () => {
  test('the skip link moves focus to the main content without changing the page', async ({
    page,
  }) => {
    await page.goto('./');
    await expect(page.getByRole('main').getByRole('link').first()).toBeVisible();
    const urlBefore = page.url();

    await page.keyboard.press('Tab');
    const skipLink = page.getByRole('link', { name: 'Skip to main content' });
    await expect(skipLink).toBeFocused();
    await expect(skipLink).toBeInViewport();
    await page.keyboard.press('Enter');

    await expect(page.getByRole('main')).toBeFocused();
    expect(page.url()).toBe(urlBefore);
    await expect(page.getByRole('heading', { level: 1, name: 'Patients' })).toBeVisible();
  });

  test('following a link moves focus to the new page, and back works the same way', async ({
    page,
  }) => {
    await page.goto('./');
    const firstPatient = page.getByRole('main').getByRole('link').first();
    await firstPatient.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('Synthetic patient')).toBeVisible();
    await expect(page.getByRole('main')).toBeFocused();

    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'Patients' })).toBeVisible();
    await expect(page.getByRole('main')).toBeFocused();
  });

  test('the chart can be swapped for a table and back by keyboard', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('main').getByRole('link').first().click();
    await page
      .getByRole('navigation', { name: 'Record sections' })
      .getByRole('link', { name: 'Trends' })
      .click();
    const toggle = page.getByRole('button', { name: 'View as table' });
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('table', { name: /results, oldest first/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'View as chart' })).toBeFocused();
  });

  test('choosing a section keeps focus on it, so keyboard users stay in the tab row', async ({
    page,
  }) => {
    await page.goto('./');
    await page.getByRole('main').getByRole('link').first().click();
    const labs = page
      .getByRole('navigation', { name: 'Record sections' })
      .getByRole('link', { name: 'Labs' });
    await labs.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Latest lab results' })).toBeVisible();
    await expect(labs).toHaveAttribute('aria-current', 'page');
    await expect(labs).toBeFocused();
  });
});
