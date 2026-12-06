import { describe, expect, it } from 'vitest';
import {
  capPerCode,
  labCodeKey,
  medicationCodeKey,
  displayName,
  isLaboratoryObservation,
  slimBundle,
  stripDigits,
} from '../scripts/slim-bundles.mjs';

const LAB_CATEGORY = [
  {
    coding: [
      { system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'laboratory' },
    ],
  },
];
const VITALS_CATEGORY = [
  {
    coding: [
      { system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'vital-signs' },
    ],
  },
];
const GLUCOSE = { coding: [{ system: 'http://loinc.org', code: '2339-0', display: 'Glucose' }] };

function lab(id: string, date: string, code = GLUCOSE) {
  return {
    fullUrl: `urn:uuid:${id}`,
    resource: {
      resourceType: 'Observation',
      id,
      status: 'final',
      category: LAB_CATEGORY,
      code,
      subject: { reference: 'urn:uuid:p1' },
      encounter: { reference: 'urn:uuid:e1' },
      effectiveDateTime: date,
      valueQuantity: { value: 90, unit: 'mg/dL' },
    },
  };
}

function rawBundle(extraEntries: unknown[] = []) {
  return {
    resourceType: 'Bundle',
    type: 'transaction',
    entry: [
      {
        fullUrl: 'urn:uuid:p1',
        resource: {
          resourceType: 'Patient',
          id: 'p1',
          text: { div: '<div>narrative</div>' },
          identifier: [{ value: '999-99-9999' }],
          address: [{ city: 'Somewhere' }],
          name: [
            { use: 'official', family: 'Kuhn96', given: ['Abe604', 'Lee12'], prefix: ['Mr.'] },
          ],
          gender: 'male',
          birthDate: '1960-02-01',
        },
        request: { method: 'POST', url: 'Patient' },
      },
      {
        fullUrl: 'urn:uuid:c1',
        resource: {
          resourceType: 'Condition',
          id: 'c1',
          clinicalStatus: {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/condition-clinical',
                code: 'active',
              },
            ],
          },
          code: { coding: [{ system: 'http://snomed.info/sct', code: '44054006' }] },
          subject: { reference: 'urn:uuid:p1' },
          onsetDateTime: '2010-01-01T00:00:00Z',
        },
      },
      {
        fullUrl: 'urn:uuid:c2',
        resource: {
          resourceType: 'Condition',
          id: 'c2',
          clinicalStatus: { coding: [{ code: 'resolved' }] },
          subject: { reference: 'urn:uuid:p1' },
        },
      },
      {
        fullUrl: 'urn:uuid:m1',
        resource: {
          resourceType: 'MedicationRequest',
          id: 'm1',
          status: 'active',
          medicationReference: { reference: 'urn:uuid:med1' },
          subject: { reference: 'urn:uuid:p1' },
          authoredOn: '2011-01-01T00:00:00Z',
        },
      },
      { fullUrl: 'urn:uuid:med1', resource: { resourceType: 'Medication', id: 'med1', code: {} } },
      { fullUrl: 'urn:uuid:med2', resource: { resourceType: 'Medication', id: 'med2', code: {} } },
      { fullUrl: 'urn:uuid:e1', resource: { resourceType: 'Encounter', id: 'e1' } },
      {
        fullUrl: 'urn:uuid:v1',
        resource: { resourceType: 'Observation', id: 'v1', category: VITALS_CATEGORY },
      },
      lab('l1', '2020-01-01T00:00:00Z'),
      lab('l2', '2022-01-01T00:00:00Z'),
      lab('l3', '2021-01-01T00:00:00Z'),
      ...extraEntries,
    ],
  };
}

const OPTIONS = { maxLabsPerCode: 40, maxMedicationRequestsPerCode: 5 };

const idsOf = (bundle: { entry: { resource: { id: string } }[] }) =>
  bundle.entry.map((entry) => entry.resource.id);

describe('stripDigits / displayName', () => {
  it('removes Synthea numeric suffixes', () => {
    expect(stripDigits('Abe604')).toBe('Abe');
    expect(stripDigits('Mary 12 Ann')).toBe('Mary Ann');
  });

  it('prefers the official name and falls back when names are missing', () => {
    expect(
      displayName({
        name: [
          { use: 'nickname', given: ['Al'] },
          { use: 'official', given: ['Alan'], family: 'Lee' },
        ],
      }),
    ).toBe('Alan Lee');
    expect(displayName({})).toBe('Unnamed patient');
    expect(displayName({ name: [{}] })).toBe('Unnamed patient');
  });
});

describe('isLaboratoryObservation', () => {
  it('accepts lab category with or without a system, rejects others', () => {
    expect(isLaboratoryObservation({ category: LAB_CATEGORY })).toBe(true);
    expect(isLaboratoryObservation({ category: [{ coding: [{ code: 'laboratory' }] }] })).toBe(
      true,
    );
    expect(isLaboratoryObservation({ category: VITALS_CATEGORY })).toBe(false);
    expect(
      isLaboratoryObservation({
        category: [{ coding: [{ system: 'other', code: 'laboratory' }] }],
      }),
    ).toBe(false);
    expect(isLaboratoryObservation({})).toBe(false);
  });
});

describe('capPerCode', () => {
  const byDate = (observation: { effectiveDateTime?: string }) => observation.effectiveDateTime;

  it('keeps the newest N results per lab code', () => {
    const observations = [
      lab('a', '2020-01-01').resource,
      lab('b', '2022-01-01').resource,
      lab('c', '2021-01-01').resource,
      lab('d', '2019-01-01', {
        coding: [{ system: 'http://loinc.org', code: '4548-4', display: 'A1c' }],
      }).resource,
    ];
    const kept = capPerCode(observations, {
      maxPerCode: 2,
      getCodeKey: labCodeKey,
      getDate: byDate,
    }).map((observation: { id: string }) => observation.id);
    expect(kept.sort()).toEqual(['b', 'c', 'd']);
  });

  it('with keepEarliest, keeps the first plus the newest N-1', () => {
    const requests = ['2010', '2014', '2011', '2013', '2012'].map((year) => ({
      id: year,
      authoredOn: `${year}-01-01`,
      medicationCodeableConcept: { coding: [{ system: 'rxnorm', code: '198014' }] },
    }));
    const kept = capPerCode(requests, {
      maxPerCode: 3,
      getCodeKey: medicationCodeKey,
      getDate: (request: { authoredOn: string }) => request.authoredOn,
      keepEarliest: true,
    }).map((request: { id: string }) => request.id);
    expect(kept.sort()).toEqual(['2010', '2013', '2014']);
  });

  it('groups medicines by coding, then by Medication reference', () => {
    expect(
      medicationCodeKey({ medicationCodeableConcept: { coding: [{ system: 's', code: '1' }] } }),
    ).toBe('s|1');
    expect(medicationCodeKey({ medicationReference: { reference: 'urn:uuid:med1' } })).toBe(
      'urn:uuid:med1',
    );
    expect(medicationCodeKey({})).toBe('(uncoded)');
  });
});

describe('slimBundle', () => {
  it('keeps only used resources and fields, strips name digits, builds the index entry', () => {
    const result = slimBundle(rawBundle(), OPTIONS);
    expect(result).not.toBeNull();
    const { bundle, indexEntry } = result!;

    expect(bundle.type).toBe('collection');
    expect(idsOf(bundle).sort()).toEqual(['c1', 'c2', 'l1', 'l2', 'l3', 'm1', 'med1', 'p1']);

    const patient = bundle.entry[0].resource;
    expect(patient).toEqual({
      resourceType: 'Patient',
      id: 'p1',
      name: [{ use: 'official', family: 'Kuhn', given: ['Abe', 'Lee'], prefix: ['Mr.'] }],
      gender: 'male',
      birthDate: '1960-02-01',
    });
    expect(bundle.entry[0]).not.toHaveProperty('request');

    const labEntry = bundle.entry.find(
      (entry: { resource: { id: string } }) => entry.resource.id === 'l1',
    );
    expect(labEntry).toBeDefined();
    expect(labEntry?.resource).not.toHaveProperty('encounter');

    expect(indexEntry).toEqual({
      id: 'p1',
      name: 'Abe Lee Kuhn',
      birthDate: '1960-02-01',
      gender: 'male',
      activeConditionCount: 1,
    });
  });

  it('applies the per-code lab cap, keeping the newest', () => {
    const { bundle } = slimBundle(rawBundle(), { ...OPTIONS, maxLabsPerCode: 1 })!;
    const labIds = idsOf(bundle).filter((id: string) => id.startsWith('l'));
    expect(labIds).toEqual(['l2']);
  });

  it('caps medication refills per medicine but keeps the first prescription', () => {
    const refills = ['2015', '2019', '2016', '2018', '2017'].map((year) => ({
      fullUrl: `urn:uuid:r${year}`,
      resource: {
        resourceType: 'MedicationRequest',
        id: `r${year}`,
        status: 'completed',
        medicationCodeableConcept: { coding: [{ system: 'rxnorm', code: '198014' }] },
        authoredOn: `${year}-01-01`,
      },
    }));
    const { bundle } = slimBundle(rawBundle(refills), {
      ...OPTIONS,
      maxMedicationRequestsPerCode: 2,
    })!;
    const refillIds = idsOf(bundle).filter((id: string) => id.startsWith('r'));
    expect(refillIds.sort()).toEqual(['r2015', 'r2019']);
  });

  it('rejects bundles without exactly one valid Patient', () => {
    expect(slimBundle({ resourceType: 'Bundle', entry: [] }, OPTIONS)).toBeNull();
    expect(slimBundle({ resourceType: 'Patient' }, OPTIONS)).toBeNull();
    expect(slimBundle(null, OPTIONS)).toBeNull();
    const twoPatients = rawBundle([{ resource: { resourceType: 'Patient', id: 'p2' } }]);
    expect(slimBundle(twoPatients, OPTIONS)).toBeNull();
  });

  it('rejects patient ids that are unsafe as file names', () => {
    const bundle = rawBundle();
    (bundle.entry[0] as { resource: { id: string } }).resource.id = '../../etc/passwd';
    expect(slimBundle(bundle, OPTIONS)).toBeNull();
  });

  it('tolerates entries without resources and patients missing optional fields', () => {
    const minimal = {
      resourceType: 'Bundle',
      entry: [
        {},
        { resource: null },
        { fullUrl: 'urn:uuid:x', resource: { resourceType: 'Patient', id: 'x' } },
      ],
    };
    const result = slimBundle(minimal, OPTIONS);
    expect(result?.indexEntry).toEqual({
      id: 'x',
      name: 'Unnamed patient',
      birthDate: null,
      gender: null,
      activeConditionCount: 0,
    });
  });
});
