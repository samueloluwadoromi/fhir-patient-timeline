# Patient Record Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the one-page patient record into an app shell with these parts:

- a patient side panel;
- summary cards;
- five URL-addressed tabs (Overview, Labs, Trends, Timeline, History);
- plain lab names and units;
- a monochrome, Inter-based visual system.

**Architecture:**

- **New pure helpers** in `src/domain/` cover display names, units, condition grouping and the record summary. They are unit-tested and contain no React.
- **One layout route** (`PatientLayout`) loads the record once and hands it to tab routes through the router's outlet context.
- **Existing components are reused.** `LabsTable`, `LabTrends`, `Timeline`, `ConditionsList` and `MedicationsList` change only where the spec asks.

**Tech Stack:**

- Vite 8, React 19, react-router 8 (`HashRouter`), TypeScript ~6.0, Recharts 3 (Trends tab only).
- Testing: Vitest 5 + Testing Library, Playwright 1.65 + `@axe-core/playwright`.
- New: `@fontsource-variable/inter`.

**Spec:** `docs/superpowers/specs/2026-12-05-record-redesign-design.md`

## Global Constraints

- **NO git commands of any kind.** The user uploads manually. Each "Checkpoint" step replaces a commit.
- $0, static, `HashRouter`, Vite `base: '/fhir-patient-timeline/'`; synthetic and public test data only.
- The exact string `Synthetic data only — not for clinical use.` stays visible on every page (`SYNTHETIC_DATA_NOTICE`).
- **Dependencies:** exactly one new runtime dependency, `@fontsource-variable/inter` (OFL-1.1). Nothing else.
- **Pure logic stays unchanged:** `normalize.ts`, `flags.ts`, `timeline.ts` and `trends.ts` keep their logic. Display-only formatting may change; comparisons always use raw unit codes.
- **Colour:** every colour is a CSS variable in the `:root` block of `src/styles/index.css`. No hard-coded colour in components.
  - Grey (slate) scale plus blue scale based on `#0b5cad`.
  - High = red, Low = violet, Normal = grey with ✓, Not evaluated = grey, warning = amber.
- **Contrast:** all text pairs meet WCAG AA (4.5:1), icons and borders 3:1. Flags always show text plus icon.
- **Type:** Inter Variable, latin, `font-display: swap`, with the current system stack as fallback.
  - Weights: 400 body; 500 labels, buttons, tabs, table headers; 600 section headings and card numbers; 700 patient name and page `h1`.
  - Scale 12/14/16/20/28 px; 8-px spacing tokens; `tabular-nums` on numbers.
- **Interaction:** `cursor: pointer` on every enabled interactive element (`a`, `button`, `summary`, `select`, `label[for]` of checkboxes, side-panel rows). Transitions only inside `@media (prefers-reduced-motion: no-preference)`.
- **Footer:** centred and muted.
- **Breakpoint:** the side panel shows at `min-width: 1024px` only.
- **Gates (all must pass at every checkpoint):** `npm run format:check`, `npm run lint` (0 warnings), `npm run typecheck`, `npm test`, `npm run build`. From Task 9 on, also `npm run test:a11y`.

## Review Focus

1. **A patient with no labs, conditions or medications:** cards read 0/0/"None"/"No activity recorded", Overview sections show their empty text, and no tab crashes. → Task 3 and Task 6 tests.
2. **A tab URL for an unknown patient** (`/patients/ghost/labs`): one "Not found" alert with the way back, not the router's Not Found page and not a crash. → Task 6 test.
3. **A garbage or stale `?test=`** (for example after switching patient on the Trends tab): falls back to `defaultTrendKey`, and the URL is not rewritten in a loop. → Task 7 test.
4. **`localStorage` throws** (blocked storage): the side panel starts open and collapsing still works for the session. → Task 8 test.
5. **Long names on a 390-px phone and in the 280-px panel:** text wraps, with no sideways page scroll. → Task 10 Playwright overflow assertion.

**Call made here:** side-panel links keep the current tab. Being on Labs and choosing another patient opens that patient's Labs. This is pinned by a Task 8 test.

---

### Task 1: Plain lab names and units

**Files:**

- Create: `src/domain/labNames.ts`
- Modify: `src/domain/format.ts` (add `formatUnit`, use it in `formatLabValue`, `formatReferenceRange`), `src/domain/trends.ts` (`formatTrendValue`, `describeTrend` use `formatUnit`)
- Test: `tests/lab-names.test.ts`, `tests/format.test.ts`

**Interfaces:**

- Produces:
  - `formatUnit(unit: string | null): string` in `format.ts`.
  - `shortLabName(display: string): string` in `labNames.ts`.
  - `labDisplayNames(labs: LabResult[]): Map<string, string>` in `labNames.ts`, keyed by `labTestKey(lab)`.

- [ ] **Step 1: Write failing tests**

```ts
// tests/format.test.ts
it('formats UCUM codes for reading', () => {
  expect(formatUnit('10*3/uL')).toBe('×10³/µL');
  expect(formatUnit('10*6/uL')).toBe('×10⁶/µL');
  expect(formatUnit('mL/min/{1.73_m2}')).toBe('mL/min/1.73 m²');
  expect(formatUnit('{nominal}')).toBe('');
  expect(formatUnit('{INR}')).toBe('');
  expect(formatUnit('/[HPF]')).toBe('/HPF');
  expect(formatUnit('ng/uL')).toBe('ng/µL');
  expect(formatUnit('{cells}/uL')).toBe('/µL');
  expect(formatUnit('mg/dL')).toBe('mg/dL');
  expect(formatUnit(null)).toBe('');
});
it('uses readable units in values and ranges', () => {
  // base lab with quantity unit '10*3/uL', value 5.29
  expect(formatLabValue(labWithUnit('10*3/uL', 5.29))).toBe('5.29 ×10³/µL');
  expect(formatLabValue(labWithUnit('{nominal}', 3))).toBe('3');
  expect(formatReferenceRange({ ...range, low: 60, high: null, unit: 'mL/min/{1.73_m2}' })).toBe(
    '≥ 60 mL/min/1.73 m²',
  );
});

// tests/lab-names.test.ts
it('shortens LOINC long names', () => {
  expect(shortLabName('Cholesterol in LDL [Mass/volume] in Serum or Plasma by Direct assay')).toBe(
    'Cholesterol in LDL',
  );
  expect(shortLabName('Leukocytes [#/volume] in Blood by Automated count')).toBe('Leukocytes');
  expect(
    shortLabName(
      'Glomerular filtration rate [Volume Rate/Area] in Serum or Plasma by Creatinine-based formula (MDRD)/1.73 sq M',
    ),
  ).toBe('Glomerular filtration rate');
  expect(shortLabName('Hemoglobin A1c/Hemoglobin.total in Blood')).toBe(
    'Hemoglobin A1c/Hemoglobin.total',
  );
  expect(shortLabName('Glucosa')).toBe('Glucosa');
  expect(shortLabName('  ')).toBe('  '); // never returns empty for non-empty input
});
it('keeps the specimen when two tests in one record would share a name', () => {
  const names = labDisplayNames([
    lab('2345-7', 'Glucose [Mass/volume] in Serum or Plasma'),
    lab('2339-0', 'Glucose [Mass/volume] in Blood'),
    lab('718-7', 'Hemoglobin [Mass/volume] in Blood'),
  ]);
  expect(names.get('http://loinc.org|2345-7')).toBe('Glucose (serum or plasma)');
  expect(names.get('http://loinc.org|2339-0')).toBe('Glucose (blood)');
  expect(names.get('http://loinc.org|718-7')).toBe('Hemoglobin');
});
```

(`lab(code, display)` is a local fixture builder. Keys are `labTestKey` values (`system|code`); `LabTrend.key` uses the same function, so table and trend links agree.)

- [ ] **Step 2: Run `npx vitest run tests/format.test.ts tests/lab-names.test.ts`.** Expected: FAIL (`formatUnit` / module not found).

- [ ] **Step 3: Implement.**
  - **`formatUnit`:**
    - Use an exact-match table first: `10*3/uL`, `10*6/uL`, `mL/min/{1.73_m2}`, `/[HPF]`.
    - Then generic rules: remove `{…}` annotations, `[` and `]`, and `10*N` → `×10` plus superscript N; replace `u` in `uL` with `µ`; trim.
  - **`shortLabName`:**
    - Cut at the first ` [`.
    - Otherwise cut at the first `in` that is followed by a specimen word: Serum, Plasma, Blood, Urine, Red Blood Cells, Specimen.
    - Otherwise cut at `by`.
    - Return the original string if the result would be empty.
  - **`labDisplayNames`:** on a collision, append the lower-cased specimen phrase in brackets.
  - **Wire `formatUnit`** into `formatLabValue` (`quantity.unit`), `formatReferenceRange` and the trend helpers.

- [ ] **Step 4: Run the same command.** Expected: PASS. Then run `npm test` and fix any existing test whose expected unit string changed: update the expectation only, never the unit logic in `flags.ts`.

- [ ] **Step 5: Checkpoint.** All gates pass.

### Task 2: Condition groups

**Files:**

- Create: `src/domain/conditions.ts`
- Test: `tests/conditions.test.ts`

**Interfaces:**

- Produces:
  - `type ConditionGroup = 'diagnosis' | 'finding'`
  - `CONDITION_GROUP_LABELS: Record<ConditionGroup, string>` = `{ diagnosis: 'Diagnoses (disorders)', finding: 'Findings and situations' }`
  - `conditionGroup(concept: CodedConcept): ConditionGroup`

- [ ] **Step 1: Failing test:**

```ts
expect(conditionGroup(c('Hyperlipidemia (disorder)'))).toBe('diagnosis');
expect(conditionGroup(c('Stress (finding)'))).toBe('finding');
expect(conditionGroup(c('Medication review due (situation)'))).toBe('finding');
expect(conditionGroup(c('Body mass index 30+ - obesity (finding)'))).toBe('finding');
expect(conditionGroup(c('Diabetes'))).toBe('diagnosis'); // untagged (live data)
expect(conditionGroup(c('Injury of knee (morphologic abnormality)'))).toBe('diagnosis');
expect(conditionGroup(c('Foo (Finding) '))).toBe('finding'); // case/space tolerant
```

- [ ] **Step 2: Run `npx vitest run tests/conditions.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** Read the trailing `\(([^)]+)\)\s*$` tag, case-insensitively. `finding` or `situation` → `'finding'`; anything else → `'diagnosis'`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Checkpoint.** All gates pass.

### Task 3: Record summary

**Files:**

- Create: `src/domain/summary.ts`
- Test: `tests/summary.test.ts`

**Interfaces:**

- Consumes: `evaluateLab`, `latestResultPerTest`, `buildTimeline`.
- Produces:

```ts
export interface FlaggedLab {
  lab: LabResult;
  evaluation: LabFlagResult;
}
export interface RecordSummary {
  activeConditionCount: number;
  activeMedicationCount: number;
  latestLabCount: number; // tests with a latest result
  outOfRange: FlaggedLab[]; // latest results flagged high/low, high first, then by name
  latestActivity: string | null; // date of buildTimeline(record)[0], or null
}
export function summarizeRecord(record: PatientRecord): RecordSummary;
```

- [ ] **Step 1: Failing tests:**
  - A record with one active and one resolved condition, one active and one stopped medication, and three tests (latest values: high, normal, no range) → counts `1 / 1 / 3`, `outOfRange` has the high one only, and `latestActivity` equals the newest event date.
  - An empty record (no conditions, medications or labs) → `0 / 0 / 0`, `outOfRange: []`, `latestActivity: null`.
- [ ] **Step 2: Run `npx vitest run tests/summary.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement** `summarizeRecord` in `summary.ts`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Checkpoint.** All gates pass.

### Task 4: Cache the live patient list

**Files:**

- Modify: `src/data/hapi.ts` (`listPatients`)
- Test: `tests/hapi-source.test.ts`

**Interfaces:**

- Produces: `HapiSource.listPatients()` returns one shared promise per instance. A failure clears it, so the next call retries. It no longer takes a signal, matching `BundledSource.listPatients()`.

- [ ] **Step 1: Failing tests** (using the existing fetch stub in that file):
  - Two calls → `fetch` called once; both results are equal.
  - First call rejects with `unavailable` → second call fetches again and succeeds.
  - An aborted `useAsync` caller does not reject a concurrent second caller. Mirror `bundled-source.test.ts` "one caller aborting…".
- [ ] **Step 2: Run `npx vitest run tests/hapi-source.test.ts`.** Expected: the new tests FAIL.
- [ ] **Step 3: Implement** the `??=` shared-request pattern from `BundledSource.listPatients`, with the same doc comment reasoning.
  - The request still has its own timeout, through `fetchJson`.
  - Keep the existing query parameters unchanged.
- [ ] **Step 4: Run.** Expected: all PASS, including the existing query-parameter test.
- [ ] **Step 5: Checkpoint.** All gates pass.

### Task 5: Visual foundation (font, tokens, global styles)

**Files:**

- Modify: `package.json` (`npm install @fontsource-variable/inter`), `src/main.tsx` (`import '@fontsource-variable/inter';` before `index.css`), `src/styles/index.css`, `src/App.tsx` (header and footer markup only)
- Test: visual (screenshots), plus the existing a11y suite

**Interfaces:**

- Produces: CSS variables later tasks use. Names are fixed here:
  - **Grey:** `--gray-50…--gray-900`
  - **Blue:** `--blue-50…--blue-900`
  - **Semantic:** `--color-text`, `--color-text-muted`, `--color-surface`, `--color-card`, `--color-border`, `--color-accent`, `--color-accent-soft`
  - **Flags:** `--flag-high-*`, `--flag-low-*`, `--flag-normal-*`, `--flag-neutral-*` (each `-bg`, `-text`, `-border`)
  - **Type:** `--text-xs/sm/md/lg/xl` (12/14/16/20/28 px)
  - **Space:** `--space-1…--space-6` (4/8/16/24/32/48 px)
  - **Shape:** `--radius-card: 12px`, `--shadow-card`
- Existing variable names used by components (`--color-primary`, `--color-high-*`…) are **renamed everywhere in the same task**. Run `grep -rn "var(--" src` before and after, and leave no dangling variable.

- [ ] **Step 1:** Install the font. Confirm with `npm ls @fontsource-variable/inter` and check that its `package.json` license is `OFL-1.1`.
- [ ] **Step 2:** Write the tokens and global rules:
  - Font stack `'Inter Variable', system-ui, …`; weights per Global Constraints; `tabular-nums` on `table`, `.card-value` and `time`.
  - The cursor rule list.
  - Header on one flex row at ≥ 1024 px.
  - Footer `text-align: center` and muted.
  - Content max width `72rem`.
  - Chart band uses `--blue-50`; the line and dots use the accent.
- [ ] **Step 3:** Run the flag colours through the dataviz validator: `node <dataviz skill base>/scripts/validate_palette.js "<high-text>,<low-text>,<normal-text>" --mode light`. Expected: no FAIL. If a check fails, adjust and re-run.
- [ ] **Step 4:** Run `npm run build && npm run test:a11y`. Expected: 16 passed. axe enforces contrast.
- [ ] **Step 5:** Screenshot the list and a record at 1280 px and 390 px; look at each. Expected: Inter visible, header in one row, footer centred, flags red / violet / grey.
- [ ] **Step 6: Checkpoint.** All gates pass. Delete the screenshots.

### Task 6: Record layout, tabs and routes

**Files:**

- Modify: `src/config/routes.ts`, `src/App.tsx` (routes), `src/hooks/useFocusOnNavigate.ts`, `src/pages/PatientDetailPage.tsx` (becomes `PatientLayout`)
- Create: `src/pages/PatientLayout.tsx`, `src/components/RecordTabs.tsx`, `src/components/SummaryCards.tsx`, `src/hooks/usePatientRecord.ts`, and placeholder tab pages `src/pages/tabs/{Overview,Labs,Trends,Timeline,History}Tab.tsx`
  - The placeholders render the existing components for now: Overview renders nothing but its heading; Labs → `LabsTable`; Trends → `LabTrends`; Timeline → `Timeline`; History → `ConditionsList` + `MedicationsList`.
  - Delete `src/pages/PatientDetailPage.tsx`.
- Test: `tests/record-layout.test.tsx` (new); update `tests/components.test.tsx` and `tests/source-routing.test.tsx`

**Interfaces:**

- Produces in `routes.ts`:

```ts
export type RecordTab = 'overview' | 'labs' | 'trends' | 'timeline' | 'history';
export const RECORD_TABS: { id: RecordTab; label: string; segment: string }[] = [
  { id: 'overview', label: 'Overview', segment: '' },
  { id: 'labs', label: 'Labs', segment: 'labs' },
  { id: 'trends', label: 'Trends', segment: 'trends' },
  { id: 'timeline', label: 'Timeline', segment: 'timeline' },
  { id: 'history', label: 'History', segment: 'history' },
];
export function recordTabPath(
  sourceId: DataSourceId,
  patientId: string,
  tab: RecordTab,
  search?: string,
): string;
export function recordTabFromPath(pathname: string): RecordTab | null; // null = not a record page
export function pageKey(pathname: string): string; // pathname minus a trailing record-tab segment
```

- `usePatientRecord(): PatientRecord` reads `useOutletContext`.
- `SummaryCards({ summary }: { summary: RecordSummary })`:
  - Cards: "Active conditions", "Active medications", "Latest results out of range", "Latest activity".
  - The out-of-range value reads `"2 of 31"`, or `"None of 31"` when zero, and links to the Labs tab.
  - "Latest activity" falls back to `"No activity recorded"`.
- `RecordTabs({ sourceId, patientId })` renders `<nav aria-label="Record sections">` with `aria-current="page"` on the active link.
- `useFocusOnNavigate` compares `pageKey(pathname)` instead of `pathname`.

- [ ] **Step 1: Failing tests** (`tests/record-layout.test.tsx`, `MemoryRouter` + `App` + fake source, as in `source-routing.test.tsx`):
  - `/patients/p1` shows the h1 name, four cards, and "Overview" as `aria-current="page"`.
  - Clicking "Labs" shows the Labs content; `getPatientRecord` was called **once** for the two views.
  - After clicking "Labs", `document.activeElement` is the Labs link. After clicking a link to another patient, it is `<main>`.
  - `/patients/ghost/labs` with a not-found source → one alert "Not found" with "Return to the patient list".
  - `/patients/p1/nonsense` → "Page not found" heading.
  - The empty record (Review Focus 1) → cards show `0`, `0`, "None of 0", "No activity recorded".
  - The document title is `"Angel Luettgen · Labs · FHIR Patient Timeline"` on the Labs tab.
  - Unit tests for `pageKey` and `recordTabFromPath`:
    - `pageKey('/live/patients/p1/labs') === '/live/patients/p1'`
    - `pageKey('/patients/p1') === '/patients/p1'`
    - `recordTabFromPath('/patients/p1/trends') === 'trends'`
    - `recordTabFromPath('/') === null`
- [ ] **Step 2: Run `npx vitest run tests/record-layout.test.tsx`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Routes: under each `SourceScope`, `patients/:patientId` → `PatientLayout`, with an index route (Overview) plus `labs`, `trends`, `timeline`, `history`, and `*` → `NotFoundPage`.
  - `PatientLayout`:
    - Keeps the loading and error rendering from today's `PatientDetailPage`, including the back link, `SwitchToBundledLink` and `TruncationNotice`.
    - On success: `PatientHeader`, `SummaryCards`, `RecordTabs`, then `<Outlet context={record} />`.
    - Page title: `${name} · ${tabLabel}`.
- [ ] **Step 4: Update the old tests.** Move the `PatientDetailPage` assertions in `components.test.tsx` to the tab that now shows each section, for example conditions under `/patients/p1/history`. Keep every assertion; only the route changes. Update `source-routing.test.tsx` the same way.
- [ ] **Step 5: Run `npm test`.** Expected: all PASS, with the test count ≥ the previous 152 plus the new tests. Explain any drop.
- [ ] **Step 6: Checkpoint.** All gates pass.

### Task 7: Overview, Labs and Trends tab content

**Files:**

- Create: `src/components/Sparkline.tsx`, `src/components/NeedsAttention.tsx`, `src/components/RecentActivity.tsx`
- Modify: `src/pages/tabs/OverviewTab.tsx`, `src/pages/tabs/LabsTab.tsx`, `src/pages/tabs/TrendsTab.tsx`, `src/components/LabsTable.tsx`, `src/components/LabTrends.tsx`, `src/components/Timeline.tsx` (export the event item renderer for reuse)
- Test: `tests/record-tabs.test.tsx` (new); update the `LabsTable` and `LabTrends` tests in `tests/components.test.tsx`

**Interfaces:**

- Consumes: `summarizeRecord`, `labDisplayNames`, `buildLabTrends`, `defaultTrendKey`, `recordTabPath`.
- Produces:
  - `Sparkline({ points, range, label }: { points: TrendPoint[]; range: ReferenceRange | null; label: string })`. An inline SVG, 120×32, with `role="img"` and `aria-label={label}`, drawing the line and the range band. No Recharts import.
  - `TimelineEventItem({ event }: { event: TimelineEvent })`, exported from `Timeline.tsx`.
  - `LabTrends({ labs, patient, selectedKey, onSelect })`. The selection is now controlled: `selectedKey: string | null`, `onSelect: (key: string) => void`.
  - `LabsTable({ labs, patient, trendHref })`, where `trendHref: (testKey: string) => string | null`. It returns null when the test has fewer than `MIN_TREND_POINTS` numeric results, in which case the name is plain text.

- [ ] **Step 1: Failing tests:**
  - **Overview:**
    - "Needs attention" lists each `summary.outOfRange` item with its short name, value, flag text and a link "View trend" to `…/trends?test=<encoded key>`.
    - Its sparkline has an `aria-label` like "Cholesterol in LDL, 12 results".
    - With no out-of-range results it shows "No latest results are out of range (31 checked)."
    - "Recent activity" shows 5 events, then a link "See full timeline" → `…/timeline`.
  - **Labs:**
    - Three groups in order, with headings "Out of range (2)", "In range (3)" and "Can't be checked (26)".
    - The last group is a `<details>`, closed by default. Its reasons appear once as a list of counts per `NOT_EVALUATED_REASON_LABELS`, not on each row.
    - Each name with a trend is a link to that trend; the name is the short name, with the full name in `title`.
    - The out-of-range filter still works.
  - **Trends:**
    - `/patients/p1/trends?test=<key>` selects that test.
    - Choosing another test in the select updates `?test=` with `replace`, so it adds no history entry.
    - `?test=garbage` shows the `defaultTrendKey` test and leaves the URL alone, with no loop (Review Focus 3).
  - **Overview does not load Recharts:** in jsdom, assert that `LabTrendChart` is not imported by any Overview module. Grep the import graph in a test with `import.meta.glob`, or assert that the Overview renders no `figure`.
- [ ] **Step 2: Run `npx vitest run tests/record-tabs.test.tsx`.** Expected: FAIL.
- [ ] **Step 3: Implement** the components above. Then:
  - Option text in the Trends select: `"<short name> (N results)"`.
  - `describeTrend` keeps the full name.
- [ ] **Step 4: Run `npm test`.** Expected: all PASS.
- [ ] **Step 5: Checkpoint.** All gates pass.

### Task 8: History tab and patient side panel

**Files:**

- Create: `src/components/PatientSidePanel.tsx`, `src/hooks/useStoredToggle.ts`
- Modify: `src/pages/tabs/HistoryTab.tsx`, `src/components/ConditionsList.tsx`, `src/pages/PatientLayout.tsx`, `src/components/PatientList.tsx` (extract the name-search filter so both use it)
- Test: `tests/side-panel.test.tsx` (new); update the `ConditionsList` assertions

**Interfaces:**

- Consumes: `conditionGroup`, `CONDITION_GROUP_LABELS`, `recordTabFromPath`, `recordTabPath`, `useDataSource`, `useAsync`.
- Produces:
  - `filterPatientsByName(patients: PatientSummary[], query: string): PatientSummary[]`, exported from `PatientList.tsx` or `src/domain/patients.ts`.
  - `useStoredToggle(key: string, initial: boolean): [boolean, (next: boolean) => void]`. It wraps `localStorage` reads and writes in `try`/`catch`; on any failure it keeps React state only. The key used is `'fhir-timeline:side-panel-open'`.
  - `ConditionsList({ conditions })` now renders two groups under `CONDITION_GROUP_LABELS`, each with active and resolved parts. A group with no items is omitted.

- [ ] **Step 1: Failing tests:**
  - **History:** "Diagnoses (disorders)" contains "Hyperlipidemia (disorder)" and an untagged "Diabetes". "Findings and situations" contains "Stress (finding)".
  - **Side panel:**
    - `<nav aria-label="Patients">` lists patients from `listPatients`, with the current one `aria-current="page"`.
    - Typing in its search filters the list.
    - On `/patients/p1/labs`, the link for p2 points to `/patients/p2/labs` (the call made in Review Focus).
    - The "Hide list" button sets `aria-expanded="false"` and hides the list. Pressing it again shows the list.
    - `listPatients` rejecting → the panel shows a short error with "Try again", and the record still renders.
    - `localStorage.getItem` / `setItem` throwing (stub with `vi.spyOn(Storage.prototype, …)`) → the panel starts open and toggling still works (Review Focus 4).
- [ ] **Step 2: Run `npx vitest run tests/side-panel.test.tsx`.** Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Place `PatientSidePanel` beside the record in `PatientLayout`, in a CSS grid with columns `280px 1fr`, or `0 1fr` when collapsed.
  - At `max-width: 1023px` the panel is `display: none`, which also removes it from the accessibility tree.
- [ ] **Step 4: Run `npm test`.** Expected: all PASS.
- [ ] **Step 5: Checkpoint.** All gates pass.

### Task 9: Styling of the new screens

**Files:**

- Modify: `src/styles/index.css` (styles for the side panel, cards, tabs, needs-attention rows, sparkline, lab groups and history groups, all with Task 5 tokens)

- [ ] **Step 1:** Write the styles. Requirements:
  - Cards: 4 across at ≥ 1024 px and 2×2 below.
  - Tab row: `overflow-x: auto` on phones, with the active tab underlined in the accent colour.
  - Side-panel rows: full-width click targets with a hover background.
  - Cards size to their content (`align-items: start`), so there are no empty columns.
  - Tables: tighter row padding, keeping a minimum row height of 44 px on phones.
- [ ] **Step 2:** Screenshot every tab at 1280 px with the panel open and collapsed, and every tab at 390 px; look at each.
  - Expected: no overlapping or clipped text, no half-empty cards, the footer centred, and pointer cursors present. Confirm with `getComputedStyle(el).cursor === 'pointer'` on a link, a button, a `summary` and a side-panel row.
- [ ] **Step 3: Checkpoint.** All gates pass. Delete the screenshots.

### Task 10: Accessibility suite, README, final verification

**Files:**

- Modify: `tests/a11y.spec.ts`, `README.md`, `docs/superpowers/specs/2026-12-05-record-redesign-design.md` (status → Implemented)

- [ ] **Step 1: Extend `a11y.spec.ts`:**
  - axe on each of the 5 tabs (bundled), the side panel collapsed, and the live record's Overview and Labs (fixtures).
  - Keyboard: Tab to "Labs", press Enter → the Labs link is still focused, and the URL ends `/labs`.
  - Overflow on mobile: `document.documentElement.scrollWidth <= innerWidth` on every tab, for a patient with a long name (use the fixture name `'Test Person With An Exceptionally Long Hyphenated-Surname'` in live fixtures) (Review Focus 5).
  - Update the existing selectors that relied on all sections being on one page; for example, the chart is now on `/trends`.
- [ ] **Step 2:** Run `npm run test:a11y`. Expected: all pass, with the count up from 16. Plant one contrast bug (`--color-text-muted: #b0b0b0`) to confirm the run goes red, then restore it and check `grep -c` = 0 for the planted value.
- [ ] **Step 3:** Update the README Features section: side panel, summary cards, tabs and their URLs, plain names and units, Inter font credit (OFL).
- [ ] **Step 4:** Run every gate from a clean install: `npm ci`, then format, lint, typecheck, test, build and `test:a11y`. Compare bundle sizes with main 301 KB / chart 417 KB and explain any change; the font adds roughly 50 KB as a separate file.
- [ ] **Step 5:** Final checkpoint. Delete `dist`, `test-results`, `playwright-report` and the screenshots. Post a DONE / DOING / LEFT report.
