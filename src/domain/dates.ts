/**
 * Parses a FHIR date/dateTime/instant ("2010", "2010-05", "2010-05-04",
 * "2010-05-04T10:00:00-05:00") to epoch milliseconds, or null when absent or invalid.
 * Partial dates resolve to the start of the period they name.
 */
export function parseFhirDate(value: string | null | undefined): number | null {
  if (!value) return null;
  const milliseconds = Date.parse(value);
  return Number.isNaN(milliseconds) ? null : milliseconds;
}

/** Sorts newest first; entries without a usable date go last. */
export function compareNewestFirst(a: string | null, b: string | null): number {
  const left = parseFhirDate(a);
  const right = parseFhirDate(b);
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return right - left;
}

const CALENDAR_DATE = /^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/;

/** Year, month, day as written; partial dates take the earliest day, the usual convention. */
function calendarParts(value: string): [number, number, number] | null {
  const match = CALENDAR_DATE.exec(value);
  if (!match) return null;
  return [Number(match[1]), match[2] ? Number(match[2]) : 1, match[3] ? Number(match[3]) : 1];
}

/**
 * Whole years between a FHIR birth date and `on`; null when either is unusable. A FHIR
 * date string for `on` is read as written (its calendar day, never shifted by the viewer's
 * time zone); a Date is read in local time, which is what "today" means to the viewer.
 */
export function ageInYears(
  birthDate: string | null,
  on: Date | string = new Date(),
): number | null {
  if (!birthDate || !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(birthDate)) return null;
  const birth = calendarParts(birthDate);
  const current =
    typeof on === 'string'
      ? calendarParts(on)
      : ([on.getFullYear(), on.getMonth() + 1, on.getDate()] as [number, number, number]);
  if (!birth || !current) return null;
  const [year, month, day] = birth;
  const [onYear, onMonth, onDay] = current;
  let age = onYear - year;
  if (onMonth < month || (onMonth === month && onDay < day)) age -= 1;
  return age >= 0 ? age : null;
}
