# Patient record redesign — design

Date: 2026-12-05. Status: implemented.

## Intent

This is a portfolio piece, and its main reader is a hiring manager skimming for about 30 seconds. In that time the record page has to show three things: what is going on with this patient, that the app handles real clinical data carefully, and that it feels like a finished product. Today all the information is there but buried. The page is one 6,800-px scroll with no summary, the 2 high results sit among 26 "Not evaluated" rows, and the styling is plain.

The chosen direction combines three ideas:

| Idea                                | What it does           |
| ----------------------------------- | ---------------------- |
| App shell with a patient side panel | Product feel           |
| Summary cards plus an Overview tab  | The first-glance story |
| Tabs, each with its own URL         | Short, focused pages   |

## Goals

- **Understood without clicking:** the patient's situation (out-of-range results, active problems, current medicines, recent events) is visible on load.
- **Faster to use:**
  - Switch patients without going back to the list.
  - Jump from any lab result straight to its trend.
  - Plain test names and units.
- **A premium, consistent visual system:** type scale, spacing, cards, tabular numbers, and one accent colour.
- **Keep everything that works today:**
  - Every feature.
  - Live mode.
  - Every loading, empty and error state.
  - Unit safety.
  - Accessibility: the axe suite stays green, and is extended to the new screens.

## Non-goals

- **Dark mode.** It would double the colour work and contrast validation; it can come later.
- **New data.** No encounters, vitals or notes are added; only the existing resources are shown better.
- **Anything in the out-of-scope list from the original spec:** auth, write-back, decision support.

## Anti-goals (failure even if it "works")

- **Hiding the story behind tabs.** The Overview tab alone must make the case.
- **Losing accessibility.** For example, tabs built as `role="tablist"` widgets that fight the URL, or focus jumping off a tab the user just clicked.
- **Inventing clinical meaning.** Examples: calling SNOMED "finding" items "social", or showing a flag that the existing evaluation did not produce.
- **A slower first load.** The Overview must not pull in the Recharts chunk.

## Constraints

- Static site, $0, HashRouter, base `/fhir-patient-timeline/`.
- Synthetic and public test data only, with the disclaimer always visible.
- All existing pure logic is reused unchanged: normalize, flags, timeline, trends.
- One new runtime dependency: the self-hosted Inter font (see Visual system). Nothing else new.

## Approaches considered

1. **Summary-first single page with a sticky jump menu.** Cheapest, and everything stays visible. It still reads as a long document, not a product.
2. **Tabs only.** Short pages, but a skimmer may never leave the first tab.
3. **Two-panel app layout only.** Product feel, but no first-glance story, and the patient list takes width from the record.
4. **Combination of all three (chosen by the user).**
   - **Gain:** the product feel of 3, the short pages of 2, and the at-a-glance story of 1 through summary cards and the Overview tab.
   - **Cost:** the largest build, about 2–3× option 1.
   - **Risk:** tabs hiding content. The Overview tab is the mitigation.

## Design

### Layout and routes

Each record tab has its own URL. Live mode uses the same paths under `/live`.

| Path                              | Tab                             |
| --------------------------------- | ------------------------------- |
| `/patients/:id`                   | Overview (default)              |
| `/patients/:id/labs`              | Labs                            |
| `/patients/:id/trends?test=<key>` | Trends, with that test selected |
| `/patients/:id/timeline`          | Timeline                        |
| `/patients/:id/history`           | History                         |

An unknown tab path shows the existing Not Found page.

**Desktop (≥ 1024 px):**

```
┌─────────────┬───────────────────────────────────────────────┐
│ Search      │ Angel Luettgen · 52 · Female   Synthetic patient│
│─────────────│ [9 active][1 active med][2 of 31 high][Latest] │
│▸Angel L.    │ Overview  Labs  Trends  Timeline  History      │
│ Benton C.   │ ─────────────────────────────────────────────  │
│ ...         │ (tab content)                                   │
│ « Hide list │                                                 │
└─────────────┴───────────────────────────────────────────────┘
```

**Phone:** no side panel (the list stays its own page, as today). The summary cards become a 2×2 grid, and the tab row scrolls sideways.

### Patient side panel (desktop only)

- **Where it appears:** on record pages only. The home page already is the full list.
- **Contents:** search box, then names with age and gender. The current patient is highlighted and marked `aria-current="page"`.
- **Collapsing:** a "Hide list / Show list" button collapses the panel. The choice is remembered in `localStorage`; if storage is unavailable, the panel simply starts open.
- **Badges:** no out-of-range badge per patient. The index has no lab data, and computing flags in the slim script would duplicate the flag logic, which is a drift risk.
- **Loading:** the list loads once per source and is shared with the list page.
  - **Bundled:** already cached.
  - **Live:** `HapiSource.listPatients` gains the same cache-with-retry-on-failure pattern `BundledSource` uses, so switching patients never re-fetches the 2-second list.
- **States:** the panel has its own loading and error states. A failure in the panel never blocks the record.

### Record header and summary cards (on every tab)

- **Header:** name, age, gender, date of birth, and the source badge.
- **Four cards:**

| Card                        | Content                                          |
| --------------------------- | ------------------------------------------------ |
| Active conditions           | Count                                            |
| Active medications          | Count                                            |
| Latest results out of range | "2 of 31"; reads "None" when zero; links to Labs |
| Latest activity             | Date of the newest timeline event                |

- Each card is plain text, so a screen reader reads it as a sentence, not a list of numbers.

### Tabs

- **Built as links, not ARIA tabs:** a `nav` labelled "Record sections", with `aria-current="page"` on the active link. They are navigations, so links are the honest semantics.
- **Loading once:** the record loads once in a patient layout route, and all tabs read it, so switching tabs does not re-fetch.
- **Focus rule change:** `useFocusOnNavigate` moves focus to `<main>` only when the patient (or the page) changes. Switching tabs within one patient leaves focus on the tab link the user chose.

### Overview tab

- **Needs attention:** each latest result flagged high or low (using the existing `evaluateLab`) shows its value, flag badge, a small hand-drawn SVG sparkline of its trend, and a link to its trend.
  - The sparkline is not Recharts, so the Overview stays light.
  - If nothing is out of range, the section says "No latest results are out of range" and names how many were checked.
- **Recent activity:** the 5 newest timeline events in the existing event format, then "See full timeline".
- **Active diagnoses and current medications:** compact lists, linking to History for the rest.

### Labs tab

- **Groups:** Out of range, then In range, then a collapsed "Can't be checked (26)" group.
  - The group explains its reasons once, for example "no reference range" or "unit differs from the range".
  - This replaces the two-line note on every row.
- **Test names:** each name is a link to its trend.
- **Kept as today:** the summary line and the out-of-range filter.

### Trends tab

- The existing `LabTrends`, with the selected test read from and written to `?test=`, so trends can be linked to directly.
- An unknown `test` value falls back to `defaultTrendKey`.

### Timeline tab

- The existing `Timeline`, unchanged in behaviour.

### History tab

- **Conditions in two groups, labelled literally by their SNOMED semantic tag:** "Diagnoses (disorders)" and "Findings and situations".
  - Items with no tag (most live data) go under Diagnoses.
  - Each group is split into active and resolved.
- **Medications:** active, then stopped, as today.

### Plain names and units (display only; comparisons still use the raw codes)

- **`shortLabName(display)`:**
  - Drops LOINC's bracketed property (`[Mass/volume]`).
  - Drops trailing specimen and method clauses (`in Serum or Plasma`, `by Automated count`).
  - If two tests in one record would get the same short name, both keep the specimen ("Glucose (blood)").
  - The full name stays available as a tooltip and in the trend's description.
- **`formatUnit(code)`:**

| Code                 | Shown as         |
| -------------------- | ---------------- |
| `10*3/uL`            | `×10³/µL`        |
| `10*6/uL`            | `×10⁶/µL`        |
| `mL/min/{1.73_m2}`   | `mL/min/1.73 m²` |
| `{nominal}`, `{INR}` | nothing          |
| `/[HPF]`             | `/HPF`           |
| `uL` anywhere        | `µL`             |

- Any other `{…}` annotation is removed.
- Used everywhere a unit is shown: table, chart, sparkline, range.
- This closes the open "raw unit codes" item.

### Visual system

**Font (added at the user's request)**

- **Inter Variable**, self-hosted from `@fontsource-variable/inter` (SIL Open Font License, free).
  - Bundled with the site: no third-party font server, nothing to pay, and it works offline.
  - Latin subset only, about 50 KB, with `font-display: swap`, so text shows at once in the fallback font.
  - Fallback is the current system stack.
- **Weights:** one variable file covers them all.

| Weight | Used for                             |
| ------ | ------------------------------------ |
| 400    | Body text                            |
| 500    | Labels, table headers, buttons, tabs |
| 600    | Section headings, card numbers       |
| 700    | Patient name and page titles         |

- **Numbers:** tabular figures (`font-variant-numeric: tabular-nums`) in tables, cards and values, so columns align.
- **Headings:** slightly tightened letter spacing on large ones.

**Type scale and space**

- **Type scale:** 5 steps (12 / 14 / 16 / 20 / 28 px) with matching line heights.
- **Spacing:** an 8-px rhythm, from one set of spacing tokens.
- **Width:** the content area has a comfortable maximum width, so lines and tables don't stretch on wide screens.
- **No dead space:** cards size to their content, so there are no tall empty columns (today the Medications card sits half empty beside a long Conditions card). Short lists sit side by side; long ones span the full width.
- **Density:** table rows tighter than today, without dropping below comfortable tap targets on phones.

**Interaction**

- **Pointer cursor** on everything clickable: links, buttons, tabs, `summary` toggles, checkbox and select labels, and the side-panel rows. Disabled controls show the default cursor.
- **States:** hover, pressed and focus styles on every control. The focus ring stays at least as visible as today.
- **Motion:** subtle hover and focus transitions, off under `prefers-reduced-motion`.

**Surfaces**

- **Cards:** 12-px radius, a hairline border and a soft shadow.
- **Colour, monochrome (added at the user's request):** a neutral grey scale plus the existing blue as the only accent. Colour is kept for meaning; everything else is shades of grey.
  - **Grey scale (cool slate, about 9 steps from near-white to near-black):** text, muted text, borders, surfaces, cards, header, footer, table stripes, the timeline rail and chart axes.
  - **Blue scale (tints and shades of the current `#0b5cad`):** links, the active tab, the selected patient in the side panel, primary buttons, focus states, the chart line and sparklines. The chart's reference band moves from green to a pale blue tint.
  - **Status colour only where it carries meaning:**
    - **High:** keeps red.
    - **Low:** moves from blue to a distinct violet, so a "low" flag can never be mistaken for a link or the selected state.
    - **Normal:** becomes neutral grey with its ✓ icon, so only out-of-range results draw the eye.
    - **Not evaluated:** stays grey.
    - **Disclaimer and synthetic badge:** keep the warning amber.
  - **Checking:**
    - Every text and background pair is checked for WCAG AA contrast (4.5:1 for text, 3:1 for icons and borders).
    - The flag colours are run through the colour-blindness checker.
    - Flags keep their text and icon, so nothing depends on colour alone.
  - **One source of truth:** all colours live as CSS variables in one place. Components never hard-code a colour.
- **Flags:** keep text plus icon.
- **Header:** tidier, with the app name, data-source switch and disclaimer aligned on one row on desktop.
- **Footer:** centred, muted, with the disclaimer and data credits.

## Testing

- **Unit tests:** `shortLabName`, `formatUnit`, condition grouping, summary-card counts, and the trend `?test=` fallback.
- **Component and routing tests:**
  - Tab routes and the active tab.
  - The record loads once across tab switches.
  - Focus stays on a tab link after a tab switch and moves to `<main>` after a patient switch.
  - The side panel's highlight, collapse and failure isolation.
  - The live list is cached.
- **Accessibility (Playwright + axe):** every tab, the side panel open and collapsed, and the phone layout.
- **Visual:** screenshots of every tab at desktop and phone sizes, checked before calling it done.

## Left to the builder

- Exact colour and shadow values, within AA.
- Sparkline dimensions.
- Breakpoint fine-tuning.
- The full short-name clause list (driven by the bundled LOINC names, with tests).

## Calls I made (please check)

1. Dark mode is out. A custom font is in: Inter, self-hosted and free.
2. The side panel shows no per-patient out-of-range badge (no lab data in the index).
3. Conditions are grouped by their literal SNOMED tag, not as "social".
4. Tabs are links with their own URLs, not ARIA tab widgets.
5. "Latest activity" replaces "Last visit" (the data has no encounters).
