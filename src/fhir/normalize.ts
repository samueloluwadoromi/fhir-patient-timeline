// Pure FHIR R4 → domain mapping. FHIR makes almost every field optional and real servers
// omit them freely, so every accessor here tolerates absence and never throws on shape.

import type {
  Bundle,
  CodeableConcept,
  Condition,
  FhirResource,
  HumanName,
  Medication,
  MedicationRequest,
  Observation,
  ObservationReferenceRange,
  Patient,
  Quantity,
  Reference,
} from 'fhir/r4';
import { compareNewestFirst, parseFhirDate } from '../domain/dates';
import type {
  CodedConcept,
  ConditionItem,
  Gender,
  LabQuantity,
  LabResult,
  MedicationItem,
  MedicationStatus,
  PatientRecord,
  PatientSummary,
  RangeApplicability,
  RecordSection,
  ReferenceRange,
  ReportedFlag,
} from '../domain/types';

export const CODE_SYSTEMS = {
  loinc: 'http://loinc.org',
  snomed: 'http://snomed.info/sct',
  rxnorm: 'http://www.nlm.nih.gov/research/umls/rxnorm',
  observationCategory: 'http://terminology.hl7.org/CodeSystem/observation-category',
  observationInterpretation: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation',
  referenceRangeMeaning: 'http://terminology.hl7.org/CodeSystem/referencerange-meaning',
} as const;

// v3 ObservationInterpretation codes that map cleanly onto the viewer's flags. Others
// ("A" abnormal, "POS", susceptibility codes…) say nothing about direction, so are ignored.
const INTERPRETATION_FLAGS: Record<string, ReportedFlag> = {
  H: 'high',
  HH: 'high',
  HU: 'high',
  L: 'low',
  LL: 'low',
  LU: 'low',
  N: 'normal',
};

const ACTIVE_CONDITION_STATUSES = new Set(['active', 'recurrence', 'relapse']);
const EXCLUDED_VERIFICATION_STATUSES = new Set(['entered-in-error', 'refuted']);
const EXCLUDED_OBSERVATION_STATUSES = new Set(['entered-in-error', 'cancelled']);
const MEDICATION_STATUS_MAP: Partial<Record<MedicationRequest['status'], MedicationStatus>> = {
  active: 'active',
  'on-hold': 'active',
  completed: 'stopped',
  stopped: 'stopped',
  cancelled: 'stopped',
};
const GENDERS: readonly Gender[] = ['male', 'female', 'other', 'unknown'];

function nonEmpty(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Label + code for a CodeableConcept, preferring a coding from `preferredSystem`. */
export function toCodedConcept(
  concept: CodeableConcept | null | undefined,
  preferredSystem?: string,
  fallbackLabel = 'Unknown',
): CodedConcept {
  const codings = concept?.coding ?? [];
  const chosen =
    codings.find((coding) => coding.system === preferredSystem && nonEmpty(coding.code)) ??
    codings.find((coding) => nonEmpty(coding.code)) ??
    codings[0];
  const display =
    nonEmpty(concept?.text) ??
    nonEmpty(chosen?.display) ??
    codings.map((coding) => nonEmpty(coding.display)).find((label) => label !== null) ??
    nonEmpty(chosen?.code) ??
    fallbackLabel;
  return {
    display,
    system: nonEmpty(chosen?.system),
    code: nonEmpty(chosen?.code),
  };
}

/**
 * Display name from the official name (else usual, else first). Digit runs are removed:
 * Synthea appends numbers to generated names ("Abe604"), and live test servers hold
 * Synthea data too. scripts/slim-bundles.mjs applies the same rule to the bundled files.
 */
export function formatHumanName(names: HumanName[] | null | undefined): string {
  const list = names ?? [];
  const name =
    list.find((candidate) => candidate.use === 'official') ??
    list.find((candidate) => candidate.use === 'usual') ??
    list[0];
  const raw =
    nonEmpty(name?.text) ??
    [...(name?.given ?? []), name?.family]
      .map((part) => nonEmpty(part))
      .filter((part): part is string => part !== null)
      .join(' ');
  const cleaned = raw
    .replace(/\d+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || 'Unnamed patient';
}

export function normalizeGender(gender: string | null | undefined): Gender {
  return GENDERS.find((known) => known === gender) ?? 'unknown';
}

export function normalizePatient(
  patient: Patient,
  activeConditionCount: number | null = null,
): PatientSummary | null {
  const id = nonEmpty(patient.id);
  if (!id) return null;
  return {
    id,
    name: formatHumanName(patient.name),
    birthDate: nonEmpty(patient.birthDate),
    gender: normalizeGender(patient.gender),
    activeConditionCount,
  };
}

/**
 * Returns null for conditions that should not be shown at all: no id, or a verification
 * status saying the diagnosis was recorded in error or ruled out.
 */
export function normalizeCondition(condition: Condition): ConditionItem | null {
  const id = nonEmpty(condition.id);
  if (!id) return null;
  const verification = condition.verificationStatus?.coding?.[0]?.code;
  if (verification && EXCLUDED_VERIFICATION_STATUSES.has(verification)) return null;

  const clinicalStatus = nonEmpty(condition.clinicalStatus?.coding?.[0]?.code);
  const abatement =
    nonEmpty(condition.abatementDateTime) ?? nonEmpty(condition.abatementPeriod?.end);
  return {
    id,
    concept: toCodedConcept(condition.code, CODE_SYSTEMS.snomed, 'Unnamed condition'),
    clinicalStatus,
    // FHIR requires clinicalStatus, but servers omit it. With no status and no end date,
    // surface the condition as active: hiding a possibly ongoing problem is the worse error.
    isActive:
      clinicalStatus !== null ? ACTIVE_CONDITION_STATUSES.has(clinicalStatus) : abatement === null,
    onset: nonEmpty(condition.onsetDateTime) ?? nonEmpty(condition.onsetPeriod?.start),
    abatement,
    recorded: nonEmpty(condition.recordedDate),
  };
}

function toLabQuantity(quantity: Quantity | undefined): LabQuantity | null {
  const value = finiteNumber(quantity?.value);
  if (value === null) return null;
  return {
    value,
    unit: nonEmpty(quantity?.unit) ?? nonEmpty(quantity?.code),
    unitCode: nonEmpty(quantity?.code) ?? nonEmpty(quantity?.unit),
    comparator: nonEmpty(quantity?.comparator),
  };
}

/** Unit a range's bounds are expressed in; null if absent or if low and high disagree. */
function rangeUnit(range: ObservationReferenceRange): string | null {
  const units = [range.low, range.high]
    .filter((bound): bound is Quantity => finiteNumber(bound?.value) !== null)
    .map((bound) => nonEmpty(bound.code) ?? nonEmpty(bound.unit));
  if (units.length === 0 || units.some((unit) => unit === null)) return null;
  return units.every((unit) => unit === units[0]) ? units[0] : null;
}

// Sex codings an Observation range may be restricted to (SNOMED CT and FHIR gender).
const SEX_CODINGS: Record<string, 'male' | 'female'> = {
  [`${CODE_SYSTEMS.snomed}|248153007`]: 'male',
  [`${CODE_SYSTEMS.snomed}|248152002`]: 'female',
  'http://hl7.org/fhir/administrative-gender|male': 'male',
  'http://hl7.org/fhir/administrative-gender|female': 'female',
};

// UCUM time units an age band may use, as fractions of a year.
const YEARS_PER_UNIT: Record<string, number> = { a: 1, mo: 1 / 12, wk: 7 / 365.25, d: 1 / 365.25 };

function isNormalMeaning(range: ObservationReferenceRange): boolean {
  const meanings = range.type?.coding ?? [];
  return (
    meanings.length === 0 ||
    meanings.some(
      (coding) =>
        coding.code === 'normal' &&
        (coding.system === undefined || coding.system === CODE_SYSTEMS.referenceRangeMeaning),
    )
  );
}

/** Undefined when the range states a population this viewer cannot interpret. */
function rangeApplicability(
  range: ObservationReferenceRange,
): RangeApplicability | null | undefined {
  let sex: 'male' | 'female' | null = null;
  for (const concept of range.appliesTo ?? []) {
    const sexes = new Set(
      (concept.coding ?? []).map((coding) => SEX_CODINGS[`${coding.system}|${coding.code}`]),
    );
    const [only] = sexes;
    if (sexes.size !== 1 || only === undefined || (sex !== null && sex !== only)) return undefined;
    sex = only;
  }
  let ageYears: RangeApplicability['ageYears'] = null;
  if (range.age) {
    const toYears = (bound: Quantity | undefined): number | null | undefined => {
      const value = finiteNumber(bound?.value);
      if (value === null) return null;
      const perUnit = YEARS_PER_UNIT[bound?.code ?? ''];
      return perUnit === undefined ? undefined : value * perUnit;
    };
    const low = toYears(range.age.low);
    const high = toYears(range.age.high);
    if (low === undefined || high === undefined) return undefined;
    ageYears = { low, high };
  }
  return sex === null && ageYears === null ? null : { sex, ageYears };
}

/**
 * The Observation's "normal" ranges (numeric or text-only), each with the population it is
 * for. Therapeutic and other non-normal meanings are dropped, and so is any range whose
 * population cannot be interpreted — it must never be applied to someone it may not fit.
 */
export function normalizeReferenceRanges(
  ranges: ObservationReferenceRange[] | null | undefined,
): ReferenceRange[] {
  const result: ReferenceRange[] = [];
  for (const range of ranges ?? []) {
    if (!isNormalMeaning(range)) continue;
    const appliesTo = rangeApplicability(range);
    if (appliesTo === undefined) continue;
    const low = finiteNumber(range.low?.value);
    const high = finiteNumber(range.high?.value);
    const text = nonEmpty(range.text);
    if (low === null && high === null && text === null) continue;
    result.push({
      low,
      high,
      unit: low !== null || high !== null ? rangeUnit(range) : null,
      text,
      source: 'observation',
      appliesTo,
    });
  }
  return result;
}

export function isLaboratoryObservation(observation: Observation): boolean {
  return (observation.category ?? []).some((category) =>
    (category.coding ?? []).some(
      (coding) =>
        coding.code === 'laboratory' &&
        (coding.system === undefined || coding.system === CODE_SYSTEMS.observationCategory),
    ),
  );
}

function observationValueText(observation: Observation): string | null {
  if (observation.valueCodeableConcept) {
    return toCodedConcept(observation.valueCodeableConcept).display;
  }
  if (typeof observation.valueBoolean === 'boolean') return observation.valueBoolean ? 'Yes' : 'No';
  return nonEmpty(observation.valueString);
}

/** The source's own high/low/normal call, from the first interpretation coding we understand. */
export function normalizeInterpretation(
  interpretations: CodeableConcept[] | null | undefined,
): ReportedFlag | null {
  for (const interpretation of interpretations ?? []) {
    for (const coding of interpretation.coding ?? []) {
      const known = coding.system === CODE_SYSTEMS.observationInterpretation && coding.code;
      if (known && Object.hasOwn(INTERPRETATION_FLAGS, known)) return INTERPRETATION_FLAGS[known];
    }
  }
  return null;
}

/** Returns null for results that must not be shown: no id, or entered-in-error/cancelled. */
export function normalizeLab(observation: Observation): LabResult | null {
  const id = nonEmpty(observation.id);
  if (!id || EXCLUDED_OBSERVATION_STATUSES.has(observation.status)) return null;

  const integerValue = finiteNumber(observation.valueInteger);
  const quantity =
    toLabQuantity(observation.valueQuantity) ??
    (integerValue !== null
      ? { value: integerValue, unit: null, unitCode: null, comparator: null }
      : null);
  return {
    id,
    concept: toCodedConcept(observation.code, CODE_SYSTEMS.loinc, 'Unnamed test'),
    effective:
      nonEmpty(observation.effectiveDateTime) ??
      nonEmpty(observation.effectivePeriod?.start) ??
      nonEmpty(observation.effectiveInstant) ??
      nonEmpty(observation.issued),
    quantity,
    valueText: quantity ? null : observationValueText(observation),
    referenceRanges: normalizeReferenceRanges(observation.referenceRange),
    reportedFlag: normalizeInterpretation(observation.interpretation),
  };
}

/** Lookup for MedicationRequest.medicationReference: bundle fullUrls, Medication/<id>, and contained (#id). */
export function indexMedications(
  medications: { fullUrl?: string; resource: Medication }[],
): Map<string, Medication> {
  const index = new Map<string, Medication>();
  for (const { fullUrl, resource } of medications) {
    if (fullUrl) index.set(fullUrl, resource);
    if (resource.id) index.set(`Medication/${resource.id}`, resource);
  }
  return index;
}

function medicationConcept(
  request: MedicationRequest,
  medicationIndex: Map<string, Medication>,
): CodedConcept {
  if (request.medicationCodeableConcept) {
    return toCodedConcept(
      request.medicationCodeableConcept,
      CODE_SYSTEMS.rxnorm,
      'Unknown medication',
    );
  }
  const reference: Reference | undefined = request.medicationReference;
  const target = nonEmpty(reference?.reference);
  const medication = target?.startsWith('#')
    ? request.contained?.find(
        (resource): resource is Medication =>
          resource.resourceType === 'Medication' && `#${resource.id}` === target,
      )
    : target
      ? medicationIndex.get(target)
      : undefined;
  if (medication?.code) {
    return toCodedConcept(medication.code, CODE_SYSTEMS.rxnorm, 'Unknown medication');
  }
  return {
    display: nonEmpty(reference?.display) ?? 'Unknown medication',
    system: null,
    code: null,
  };
}

function latestDate(dates: (string | null | undefined)[]): string | null {
  return (
    dates
      .map((date) => nonEmpty(date))
      .filter((date): date is string => parseFhirDate(date) !== null)
      .sort(compareNewestFirst)[0] ?? null
  );
}

/**
 * Merges MedicationRequests into one item per medicine. Synthea writes a request per refill,
 * so a medicine is "active" if any request is active, "stopped" if all are finished.
 * `endedOn` comes only from an explicit end (dispense validity or dosage bounds) on a stopped
 * medicine; it is never inferred from the last refill.
 */
export function normalizeMedications(
  requests: MedicationRequest[],
  medicationIndex: Map<string, Medication> = new Map(),
): MedicationItem[] {
  const groups = new Map<string, { concept: CodedConcept; requests: MedicationRequest[] }>();
  for (const request of requests) {
    if (!nonEmpty(request.id) || request.status === 'entered-in-error') continue;
    const concept = medicationConcept(request, medicationIndex);
    const key =
      concept.code !== null
        ? `${concept.system ?? ''}|${concept.code}`
        : `text|${concept.display.toLowerCase()}`;
    const group = groups.get(key);
    if (group) group.requests.push(request);
    else groups.set(key, { concept, requests: [request] });
  }

  const items: MedicationItem[] = [];
  for (const { concept, requests: groupRequests } of groups.values()) {
    const byNewest = [...groupRequests].sort((a, b) =>
      compareNewestFirst(nonEmpty(a.authoredOn), nonEmpty(b.authoredOn)),
    );
    const statuses = groupRequests.map((request) => MEDICATION_STATUS_MAP[request.status]);
    const status: MedicationStatus = statuses.includes('active')
      ? 'active'
      : statuses.includes('stopped')
        ? 'stopped'
        : 'unknown';
    const datedRequests = byNewest.filter((request) => parseFhirDate(request.authoredOn) !== null);
    items.push({
      id: byNewest[byNewest.length - 1].id as string,
      concept,
      status,
      startedOn: nonEmpty(datedRequests[datedRequests.length - 1]?.authoredOn),
      lastPrescribedOn: nonEmpty(datedRequests[0]?.authoredOn),
      endedOn:
        status === 'stopped'
          ? latestDate(
              groupRequests.flatMap((request) => [
                request.dispenseRequest?.validityPeriod?.end,
                ...(request.dosageInstruction ?? []).map(
                  (dosage) => dosage.timing?.repeat?.boundsPeriod?.end,
                ),
              ]),
            )
          : null,
      requestCount: groupRequests.length,
      dosage:
        byNewest
          .flatMap((request) => request.dosageInstruction ?? [])
          .map((dosage) => nonEmpty(dosage.text))
          .find((text) => text !== null) ?? null,
    });
  }
  return items.sort((a, b) => compareNewestFirst(a.lastPrescribedOn, b.lastPrescribedOn));
}

type Entry<T> = { fullUrl?: string; resource: T };

/** Splits any Bundle (collection, searchset, transaction) into the resource types we use. */
export function splitBundle(bundle: Bundle<FhirResource> | null | undefined) {
  const entries = (bundle?.entry ?? []).filter(
    (entry): entry is Entry<FhirResource> => entry?.resource?.resourceType !== undefined,
  );
  const ofType = <T extends FhirResource>(type: T['resourceType']) =>
    entries.filter((entry): entry is Entry<T> => entry.resource.resourceType === type);
  return {
    patients: ofType<Patient>('Patient').map((entry) => entry.resource),
    conditions: ofType<Condition>('Condition').map((entry) => entry.resource),
    medicationRequests: ofType<MedicationRequest>('MedicationRequest').map(
      (entry) => entry.resource,
    ),
    medications: ofType<Medication>('Medication'),
    observations: ofType<Observation>('Observation').map((entry) => entry.resource),
  };
}

const notNull = <T>(value: T | null): value is T => value !== null;

/** Builds the full domain record for one patient from already-fetched resources. */
export function buildPatientRecord(
  resources: ReturnType<typeof splitBundle>,
  patientId: string,
  truncatedSections: RecordSection[] = [],
): PatientRecord | null {
  const patientResource = resources.patients.find((patient) => patient.id === patientId);
  const conditions = resources.conditions.map(normalizeCondition).filter(notNull);
  const patient = patientResource
    ? normalizePatient(patientResource, conditions.filter((condition) => condition.isActive).length)
    : null;
  if (!patient) return null;
  return {
    patient,
    conditions,
    medications: normalizeMedications(
      resources.medicationRequests,
      indexMedications(resources.medications),
    ),
    labs: resources.observations
      .filter(isLaboratoryObservation)
      .map(normalizeLab)
      .filter(notNull)
      .sort((a, b) => compareNewestFirst(a.effective, b.effective)),
    truncatedSections,
  };
}
