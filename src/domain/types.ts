// Domain types the UI renders. Built from FHIR by src/fhir/normalize.ts; the UI never
// reads raw FHIR. Optional FHIR fields surface here as `null`, never as `undefined`.

export type Gender = 'male' | 'female' | 'other' | 'unknown';

/** A coded concept reduced to what the UI shows: a label plus the code behind it. */
export interface CodedConcept {
  display: string;
  system: string | null;
  code: string | null;
}

export interface PatientSummary {
  id: string;
  name: string;
  /** FHIR date: YYYY, YYYY-MM or YYYY-MM-DD. */
  birthDate: string | null;
  gender: Gender;
  /** Null when the source cannot supply it cheaply (e.g. a live server's patient search). */
  activeConditionCount: number | null;
}

export interface ConditionItem {
  id: string;
  concept: CodedConcept;
  /** Raw FHIR clinicalStatus code (active, recurrence, relapse, inactive, remission, resolved). */
  clinicalStatus: string | null;
  isActive: boolean;
  onset: string | null;
  abatement: string | null;
  recorded: string | null;
}

export type MedicationStatus = 'active' | 'stopped' | 'unknown';

/** One medicine, merged from all its MedicationRequests (Synthea writes one per refill). */
export interface MedicationItem {
  id: string;
  concept: CodedConcept;
  status: MedicationStatus;
  /** Earliest authoredOn across the medicine's requests. */
  startedOn: string | null;
  /** Latest authoredOn across the medicine's requests. */
  lastPrescribedOn: string | null;
  /** Only when the source states an end (validity or dosage bounds); never inferred. */
  endedOn: string | null;
  requestCount: number;
  dosage: string | null;
}

export interface LabQuantity {
  value: number;
  /** Human-readable unit, e.g. "mg/dL". */
  unit: string | null;
  /** Machine unit code (UCUM), used for unit-safety comparisons. */
  unitCode: string | null;
  /** FHIR comparator ("<", ">=", ...) when the result is not an exact value. */
  comparator: string | null;
}

export type ReferenceRangeSource = 'observation' | 'illustrative';

/** Who a range is for, as the Observation states it. Null fields mean "no restriction". */
export interface RangeApplicability {
  sex: 'male' | 'female' | null;
  /** Inclusive age band in years. */
  ageYears: { low: number | null; high: number | null } | null;
}

export interface ReferenceRange {
  low: number | null;
  high: number | null;
  /** UCUM code (or unit text) the bounds are expressed in. Null when the source omits it. */
  unit: string | null;
  text: string | null;
  source: ReferenceRangeSource;
  /** Null when the range applies to everyone. */
  appliesTo: RangeApplicability | null;
}

/** A high/low/normal call the source itself made (FHIR Observation.interpretation). */
export type ReportedFlag = 'high' | 'low' | 'normal';

export interface LabResult {
  id: string;
  concept: CodedConcept;
  effective: string | null;
  quantity: LabQuantity | null;
  /** Non-numeric results (coded or free text), e.g. "Negative". */
  valueText: string | null;
  /**
   * The Observation's "normal" reference ranges, each with who it applies to. Ranges this
   * viewer cannot interpret (unknown population, odd age unit) are dropped here.
   */
  referenceRanges: ReferenceRange[];
  /** The lab's own interpretation, when it sent one this viewer understands. */
  reportedFlag: ReportedFlag | null;
}

export type RecordSection = 'conditions' | 'medications' | 'labs';

/** What range selection needs to know about the patient. */
export type PatientContext = Pick<PatientSummary, 'gender' | 'birthDate'>;

export interface PatientRecord {
  patient: PatientSummary;
  conditions: ConditionItem[];
  medications: MedicationItem[];
  labs: LabResult[];
  /** Sections the source returned only part of (a live server's page cap was reached). */
  truncatedSections: RecordSection[];
}
