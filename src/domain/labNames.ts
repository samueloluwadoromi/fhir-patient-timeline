import { labTestKey } from './labs';
import type { LabResult } from './types';

/** Specimen phrases LOINC long names end with ("… in Serum or Plasma"). */
const SPECIMEN_CLAUSE =
  / in (Serum or Plasma|Serum|Plasma|Blood|Urine|Red Blood Cells|Specimen|Body fluid|Cerebral spinal fluid|Stool)\b/i;
const PROPERTY_CLAUSE = / \[/;
const METHOD_CLAUSE = / by /;

/**
 * A readable name from a LOINC long name: "Cholesterol in LDL [Mass/volume] in Serum or
 * Plasma by Direct assay" → "Cholesterol in LDL". Cuts at the first property ("[…]"),
 * specimen ("in Blood") or method ("by …") clause; a name with none is returned as is,
 * and a cut that would leave nothing is not made. Display only: identity stays the code.
 */
export function shortLabName(display: string): string {
  const cuts = [PROPERTY_CLAUSE, SPECIMEN_CLAUSE, METHOD_CLAUSE]
    .map((pattern) => display.search(pattern))
    .filter((index) => index > 0);
  return cuts.length === 0 ? display : display.slice(0, Math.min(...cuts));
}

function specimenOf(display: string): string | null {
  return SPECIMEN_CLAUSE.exec(display)?.[1]?.toLowerCase() ?? null;
}

/**
 * Short names for every test in a record, keyed by labTestKey. Where two tests would read
 * the same ("Glucose" for blood and for serum), each gains its specimen; if that still
 * does not tell them apart, both keep their full name.
 */
export function labDisplayNames(labs: LabResult[]): Map<string, string> {
  const fullNames = new Map<string, string>();
  for (const lab of labs) {
    const key = labTestKey(lab);
    if (!fullNames.has(key)) fullNames.set(key, lab.concept.display);
  }
  const shortNameCounts = new Map<string, number>();
  for (const display of fullNames.values()) {
    const shortName = shortLabName(display).toLowerCase();
    shortNameCounts.set(shortName, (shortNameCounts.get(shortName) ?? 0) + 1);
  }
  const withSpecimen = new Map<string, string>();
  for (const [key, display] of fullNames) {
    const shortName = shortLabName(display);
    const isShared = (shortNameCounts.get(shortName.toLowerCase()) ?? 0) > 1;
    const specimen = specimenOf(display);
    withSpecimen.set(
      key,
      !isShared ? shortName : specimen ? `${shortName} (${specimen})` : display,
    );
  }
  const finalCounts = new Map<string, number>();
  for (const name of withSpecimen.values()) {
    finalCounts.set(name.toLowerCase(), (finalCounts.get(name.toLowerCase()) ?? 0) + 1);
  }
  return new Map(
    [...withSpecimen].map(([key, name]) => [
      key,
      (finalCounts.get(name.toLowerCase()) ?? 0) > 1 ? (fullNames.get(key) ?? name) : name,
    ]),
  );
}
