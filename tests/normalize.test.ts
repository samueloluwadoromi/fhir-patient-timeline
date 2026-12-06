import type {
  Bundle,
  Condition,
  FhirResource,
  Medication,
  MedicationRequest,
  Observation,
  Patient,
} from 'fhir/r4';
import { describe, expect, it } from 'vitest';
import {
  buildPatientRecord,
  formatHumanName,
  indexMedications,
  normalizeCondition,
  normalizeGender,
  normalizeLab,
  normalizeMedications,
  normalizePatient,
  normalizeInterpretation,
  normalizeReferenceRanges,
  splitBundle,
  toCodedConcept,
} from '../src/fhir/normalize';

const LAB_CATEGORY = [
  {
    coding: [
      { system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'laboratory' },
    ],
  },
];

describe('toCodedConcept', () => {
  it('prefers text, then the preferred system display, then any display, then the code', () => {
    const concept = {
      coding: [
        { system: 'other', code: 'x1', display: 'Other label' },
        { system: 'http://snomed.info/sct', code: '44054006', display: 'Diabetes' },
      ],
    };
    expect(toCodedConcept(concept, 'http://snomed.info/sct')).toEqual({
      display: 'Diabetes',
      system: 'http://snomed.info/sct',
      code: '44054006',
    });
    expect(toCodedConcept({ ...concept, text: ' Type 2 diabetes ' }).display).toBe(
      'Type 2 diabetes',
    );
    expect(toCodedConcept({ coding: [{ code: '123' }] }).display).toBe('123');
  });

  it('falls back to a label when the concept is missing or empty', () => {
    expect(toCodedConcept(undefined, undefined, 'Unnamed')).toEqual({
      display: 'Unnamed',
      system: null,
      code: null,
    });
    expect(toCodedConcept({ coding: [] }).display).toBe('Unknown');
    expect(toCodedConcept({ text: '   ' }).display).toBe('Unknown');
  });
});

describe('formatHumanName / normalizeGender / normalizePatient', () => {
  it('prefers official, then usual, then the first name; strips Synthea digits', () => {
    expect(
      formatHumanName([
        { use: 'nickname', given: ['Al'] },
        { use: 'official', given: ['Abe604', 'Lee'], family: 'Kuhn96' },
      ]),
    ).toBe('Abe Lee Kuhn');
    expect(
      formatHumanName([
        { use: 'old', given: ['Old'] },
        { use: 'usual', text: 'Usual Name' },
      ]),
    ).toBe('Usual Name');
    expect(formatHumanName([{ family: 'Only' }])).toBe('Only');
  });

  it('handles missing and empty names', () => {
    expect(formatHumanName(undefined)).toBe('Unnamed patient');
    expect(formatHumanName([])).toBe('Unnamed patient');
    expect(formatHumanName([{ given: ['', '  '] }])).toBe('Unnamed patient');
    expect(formatHumanName([{ given: ['123'] }])).toBe('Unnamed patient');
  });

  it('maps unknown genders to "unknown"', () => {
    expect(normalizeGender('female')).toBe('female');
    expect(normalizeGender('F')).toBe('unknown');
    expect(normalizeGender(undefined)).toBe('unknown');
  });

  it('normalizes a bare patient and rejects one without an id', () => {
    expect(normalizePatient({ resourceType: 'Patient', id: 'p1' })).toEqual({
      id: 'p1',
      name: 'Unnamed patient',
      birthDate: null,
      gender: 'unknown',
      activeConditionCount: null,
    });
    expect(normalizePatient({ resourceType: 'Patient' })).toBeNull();
  });
});

describe('normalizeCondition', () => {
  const base: Condition = {
    resourceType: 'Condition',
    id: 'c1',
    subject: { reference: 'Patient/p1' },
  };

  it('maps a full condition', () => {
    const condition: Condition = {
      ...base,
      clinicalStatus: { coding: [{ code: 'resolved' }] },
      code: {
        coding: [
          { system: 'http://snomed.info/sct', code: '444814009', display: 'Viral sinusitis' },
        ],
      },
      onsetDateTime: '2015-03-01T10:00:00Z',
      abatementDateTime: '2015-03-20T10:00:00Z',
      recordedDate: '2015-03-01T10:00:00Z',
    };
    expect(normalizeCondition(condition)).toEqual({
      id: 'c1',
      concept: { display: 'Viral sinusitis', system: 'http://snomed.info/sct', code: '444814009' },
      clinicalStatus: 'resolved',
      isActive: false,
      onset: '2015-03-01T10:00:00Z',
      abatement: '2015-03-20T10:00:00Z',
      recorded: '2015-03-01T10:00:00Z',
    });
  });

  it('treats recurrence and relapse as active; uses period dates', () => {
    const relapse = normalizeCondition({
      ...base,
      clinicalStatus: { coding: [{ code: 'relapse' }] },
      onsetPeriod: { start: '2020-01-01' },
    });
    expect(relapse?.isActive).toBe(true);
    expect(relapse?.onset).toBe('2020-01-01');
  });

  it('with no clinical status, is active only when there is no end date', () => {
    expect(normalizeCondition(base)?.isActive).toBe(true);
    expect(normalizeCondition({ ...base, abatementDateTime: '2020-01-01' })?.isActive).toBe(false);
    expect(normalizeCondition(base)?.concept.display).toBe('Unnamed condition');
  });

  it('drops conditions without an id, entered in error, or refuted', () => {
    expect(normalizeCondition({ ...base, id: undefined })).toBeNull();
    expect(
      normalizeCondition({
        ...base,
        verificationStatus: { coding: [{ code: 'entered-in-error' }] },
      }),
    ).toBeNull();
    expect(
      normalizeCondition({ ...base, verificationStatus: { coding: [{ code: 'refuted' }] } }),
    ).toBeNull();
  });
});

describe('normalizeLab / normalizeReferenceRanges', () => {
  const base: Observation = {
    resourceType: 'Observation',
    id: 'o1',
    status: 'final',
    category: LAB_CATEGORY,
    code: { coding: [{ system: 'http://loinc.org', code: '2345-7', display: 'Glucose' }] },
  };

  it('maps a quantity result, preferring the UCUM code for unit safety', () => {
    const lab = normalizeLab({
      ...base,
      effectiveDateTime: '2020-01-01T00:00:00Z',
      valueQuantity: {
        value: 105,
        unit: 'mg/dL',
        system: 'http://unitsofmeasure.org',
        code: 'mg/dL',
      },
    });
    expect(lab).toEqual({
      id: 'o1',
      concept: { display: 'Glucose', system: 'http://loinc.org', code: '2345-7' },
      effective: '2020-01-01T00:00:00Z',
      quantity: { value: 105, unit: 'mg/dL', unitCode: 'mg/dL', comparator: null },
      valueText: null,
      referenceRanges: [],
      reportedFlag: null,
    });
  });

  it('keeps comparators and handles integer, coded, string and boolean values', () => {
    expect(
      normalizeLab({ ...base, valueQuantity: { value: 5, comparator: '<' } })?.quantity,
    ).toEqual({
      value: 5,
      unit: null,
      unitCode: null,
      comparator: '<',
    });
    expect(normalizeLab({ ...base, valueInteger: 7 })?.quantity?.value).toBe(7);
    expect(
      normalizeLab({ ...base, valueCodeableConcept: { coding: [{ display: 'Negative' }] } })
        ?.valueText,
    ).toBe('Negative');
    expect(normalizeLab({ ...base, valueString: 'Cloudy' })?.valueText).toBe('Cloudy');
    expect(normalizeLab({ ...base, valueBoolean: false })?.valueText).toBe('No');
  });

  it('tolerates a result with no value, date or code', () => {
    const lab = normalizeLab({ resourceType: 'Observation', id: 'o2', status: 'final', code: {} });
    expect(lab).toEqual({
      id: 'o2',
      concept: { display: 'Unnamed test', system: null, code: null },
      effective: null,
      quantity: null,
      valueText: null,
      referenceRanges: [],
      reportedFlag: null,
    });
  });

  it('ignores a non-finite value', () => {
    expect(normalizeLab({ ...base, valueQuantity: { value: Number.NaN } })?.quantity).toBeNull();
  });

  it('falls back through period start, instant and issued for the date', () => {
    expect(normalizeLab({ ...base, effectivePeriod: { start: '2021-01-01' } })?.effective).toBe(
      '2021-01-01',
    );
    expect(normalizeLab({ ...base, issued: '2022-01-01T00:00:00Z' })?.effective).toBe(
      '2022-01-01T00:00:00Z',
    );
  });

  it('drops results without an id, entered in error, or cancelled', () => {
    expect(normalizeLab({ ...base, id: undefined })).toBeNull();
    expect(normalizeLab({ ...base, status: 'entered-in-error' })).toBeNull();
    expect(normalizeLab({ ...base, status: 'cancelled' })).toBeNull();
  });

  it('keeps normal ranges, numeric or text-only, with their units', () => {
    expect(
      normalizeReferenceRanges([
        { text: 'see note' },
        { low: { value: 70, code: 'mg/dL' }, high: { value: 99, code: 'mg/dL' } },
      ]),
    ).toEqual([
      {
        low: null,
        high: null,
        unit: null,
        text: 'see note',
        source: 'observation',
        appliesTo: null,
      },
      { low: 70, high: 99, unit: 'mg/dL', text: null, source: 'observation', appliesTo: null },
    ]);
  });

  it('reports no unit when bounds disagree or omit units; drops empty ranges', () => {
    expect(
      normalizeReferenceRanges([
        { low: { value: 1, code: 'mg/dL' }, high: { value: 2, code: 'g/L' } },
      ])[0].unit,
    ).toBeNull();
    expect(normalizeReferenceRanges([{ high: { value: 2 } }])[0].unit).toBeNull();
    expect(normalizeReferenceRanges(undefined)).toEqual([]);
    expect(normalizeReferenceRanges([{}])).toEqual([]);
  });
});

describe('normalizeReferenceRanges populations', () => {
  const MEANING = 'http://terminology.hl7.org/CodeSystem/referencerange-meaning';
  const SNOMED = 'http://snomed.info/sct';

  it('reads sex and age restrictions (as on the public HAPI server)', () => {
    const [range] = normalizeReferenceRanges([
      {
        low: { value: 70, code: 'mg/dL' },
        high: { value: 110, code: 'mg/dL' },
        type: { coding: [{ system: MEANING, code: 'normal' }] },
        appliesTo: [{ coding: [{ system: SNOMED, code: '248153007', display: 'Male' }] }],
        age: { low: { value: 18, code: 'a' }, high: { value: 120, code: 'a' } },
      },
    ]);
    expect(range.appliesTo).toEqual({ sex: 'male', ageYears: { low: 18, high: 120 } });
    const [months] = normalizeReferenceRanges([
      { low: { value: 1 }, age: { high: { value: 6, code: 'mo' } } },
    ]);
    expect(months.appliesTo).toEqual({ sex: null, ageYears: { low: null, high: 0.5 } });
  });

  it('drops non-normal meanings and populations it cannot interpret', () => {
    expect(
      normalizeReferenceRanges([
        { low: { value: 1 }, appliesTo: [{ text: 'pregnant' }] },
        { low: { value: 2 }, type: { coding: [{ system: MEANING, code: 'therapeutic' }] } },
        { low: { value: 3 }, age: { low: { value: 18, unit: 'years' } } },
        {
          low: { value: 4 },
          appliesTo: [
            { coding: [{ system: SNOMED, code: '248153007' }] },
            { coding: [{ system: SNOMED, code: '248152002' }] },
          ],
        },
        { low: { value: 5 }, type: { coding: [{ system: MEANING, code: 'normal' }] } },
      ]).map((range) => range.low),
    ).toEqual([5]);
  });
});

describe('normalizeInterpretation', () => {
  const V3 = 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation';
  it('maps directional codes and ignores the rest', () => {
    const of = (code: string, system = V3) =>
      normalizeInterpretation([{ coding: [{ system, code }] }]);
    expect(of('H')).toBe('high');
    expect(of('HH')).toBe('high');
    expect(of('LL')).toBe('low');
    expect(of('N')).toBe('normal');
    expect(of('A')).toBeNull();
    expect(of('H', 'http://local/codes')).toBeNull();
    expect(of('constructor')).toBeNull();
    expect(normalizeInterpretation(undefined)).toBeNull();
    expect(
      normalizeInterpretation([
        { coding: [{ system: V3, code: 'A' }] },
        { coding: [{ system: V3, code: 'L' }] },
      ]),
    ).toBe('low');
  });
});

describe('normalizeMedications', () => {
  const rxnorm = (code: string, display: string) => ({
    coding: [{ system: 'http://www.nlm.nih.gov/research/umls/rxnorm', code, display }],
  });
  const request = (overrides: Partial<MedicationRequest>): MedicationRequest => ({
    resourceType: 'MedicationRequest',
    id: 'r',
    status: 'completed',
    intent: 'order',
    subject: { reference: 'Patient/p1' },
    ...overrides,
  });

  it('merges refills into one medicine with start, last and active status', () => {
    const [item, ...rest] = normalizeMedications([
      request({
        id: 'r1',
        authoredOn: '2015-01-01',
        medicationCodeableConcept: rxnorm('1', 'Metformin'),
      }),
      request({
        id: 'r2',
        status: 'active',
        authoredOn: '2020-01-01',
        medicationCodeableConcept: rxnorm('1', 'Metformin'),
        dosageInstruction: [{ text: 'Twice daily' }],
      }),
      request({
        id: 'r3',
        authoredOn: '2018-01-01',
        medicationCodeableConcept: rxnorm('1', 'Metformin'),
      }),
    ]);
    expect(rest).toEqual([]);
    expect(item).toEqual({
      id: 'r1',
      concept: {
        display: 'Metformin',
        system: 'http://www.nlm.nih.gov/research/umls/rxnorm',
        code: '1',
      },
      status: 'active',
      startedOn: '2015-01-01',
      lastPrescribedOn: '2020-01-01',
      endedOn: null,
      requestCount: 3,
      dosage: 'Twice daily',
    });
  });

  it('marks finished medicines stopped; takes endedOn only from explicit ends', () => {
    const [noEnd] = normalizeMedications([
      request({
        id: 'a',
        authoredOn: '2015-01-01',
        medicationCodeableConcept: rxnorm('2', 'Naproxen'),
      }),
    ]);
    expect(noEnd.status).toBe('stopped');
    expect(noEnd.endedOn).toBeNull();

    const [withEnd] = normalizeMedications([
      request({
        id: 'b',
        status: 'stopped',
        medicationCodeableConcept: rxnorm('3', 'Amoxicillin'),
        dispenseRequest: { validityPeriod: { end: '2016-02-01' } },
        dosageInstruction: [{ timing: { repeat: { boundsPeriod: { end: '2016-03-01' } } } }],
      }),
    ]);
    expect(withEnd.endedOn).toBe('2016-03-01');
    expect(withEnd.startedOn).toBeNull();
  });

  it('resolves medicationReference via the bundle, contained resources, or display', () => {
    const heparin: Medication = {
      resourceType: 'Medication',
      id: 'c1',
      code: rxnorm('5', 'Heparin'),
    };
    const index = indexMedications([
      {
        fullUrl: 'urn:uuid:m1',
        resource: { resourceType: 'Medication', id: 'm1', code: rxnorm('4', 'Insulin') },
      },
    ]);
    const items = normalizeMedications(
      [
        request({ id: 'x', medicationReference: { reference: 'urn:uuid:m1' } }),
        request({ id: 'y', medicationReference: { reference: 'Medication/m1' } }),
        request({
          id: 'z',
          medicationReference: { reference: '#c1' },
          contained: [heparin],
        }),
        request({
          id: 'w',
          medicationReference: { reference: 'Medication/missing', display: 'Aspirin' },
        }),
        request({ id: 'v' }),
      ],
      index,
    );
    expect(items.map((item) => [item.concept.display, item.requestCount]).sort()).toEqual([
      ['Aspirin', 1],
      ['Heparin', 1],
      ['Insulin', 2],
      ['Unknown medication', 1],
    ]);
  });

  it('skips entered-in-error and id-less requests; unknown statuses stay unknown', () => {
    const items = normalizeMedications([
      request({ id: 'e', status: 'entered-in-error', medicationCodeableConcept: rxnorm('6', 'A') }),
      request({ id: undefined, medicationCodeableConcept: rxnorm('7', 'B') }),
      request({ id: 'd', status: 'draft', medicationCodeableConcept: rxnorm('8', 'C') }),
    ]);
    expect(items.map((item) => [item.concept.display, item.status])).toEqual([['C', 'unknown']]);
  });
});

describe('buildPatientRecord / splitBundle', () => {
  const patient: Patient = { resourceType: 'Patient', id: 'p1', name: [{ given: ['Ann'] }] };
  const bundle: Bundle<FhirResource> = {
    resourceType: 'Bundle',
    type: 'collection',
    entry: [
      { resource: patient },
      {
        resource: {
          resourceType: 'Condition',
          id: 'c1',
          subject: { reference: 'Patient/p1' },
          clinicalStatus: { coding: [{ code: 'active' }] },
        },
      },
      {
        resource: {
          resourceType: 'Condition',
          id: 'c2',
          subject: { reference: 'Patient/p1' },
          clinicalStatus: { coding: [{ code: 'resolved' }] },
        },
      },
      {
        resource: {
          resourceType: 'Observation',
          id: 'old',
          status: 'final',
          category: LAB_CATEGORY,
          code: {},
          effectiveDateTime: '2019-01-01',
        },
      },
      {
        resource: {
          resourceType: 'Observation',
          id: 'new',
          status: 'final',
          category: LAB_CATEGORY,
          code: {},
          effectiveDateTime: '2021-01-01',
        },
      },
      {
        resource: {
          resourceType: 'Observation',
          id: 'vital',
          status: 'final',
          category: [{ coding: [{ code: 'vital-signs' }] }],
          code: {},
        },
      },
      {},
    ],
  };

  it('builds a record with active count, labs only, newest first', () => {
    const record = buildPatientRecord(splitBundle(bundle), 'p1');
    expect(record?.patient).toEqual({
      id: 'p1',
      name: 'Ann',
      birthDate: null,
      gender: 'unknown',
      activeConditionCount: 1,
    });
    expect(record?.conditions).toHaveLength(2);
    expect(record?.labs.map((lab) => lab.id)).toEqual(['new', 'old']);
    expect(record?.medications).toEqual([]);
  });

  it('returns null when the patient is absent; tolerates empty bundles', () => {
    expect(buildPatientRecord(splitBundle(bundle), 'nobody')).toBeNull();
    expect(buildPatientRecord(splitBundle(undefined), 'p1')).toBeNull();
    expect(splitBundle({ resourceType: 'Bundle', type: 'searchset' }).patients).toEqual([]);
  });
});
