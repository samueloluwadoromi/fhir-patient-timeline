#!/usr/bin/env node
// Slims raw Synthea FHIR R4 bundles into the small per-patient bundles the app ships.
//
// Usage: node scripts/slim-bundles.mjs [--input output/fhir] [--output public/data/patients]
//                                      [--max-patients 15] [--max-labs-per-code 20]
//                                      [--max-meds-per-code 5]
//
// Keeps Patient, Condition, MedicationRequest (+ any Medication it references) and
// laboratory Observations; every other resource type is dropped. Long histories are capped
// per code (labs: newest N; medication refills: first + newest N-1). Each kept resource is
// reduced to an allowlist of fields the viewer reads. No dependencies beyond Node.

import { readdir, readFile, rm, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

/** Fields kept per resource type. Anything not listed (narrative text, identifiers,
 *  addresses, telecom, extensions, encounter links) is dropped. */
export const FIELD_ALLOWLIST = {
  Patient: ['resourceType', 'id', 'name', 'gender', 'birthDate', 'deceasedDateTime'],
  Condition: [
    'resourceType',
    'id',
    'clinicalStatus',
    'verificationStatus',
    'category',
    'code',
    'subject',
    'onsetDateTime',
    'abatementDateTime',
    'recordedDate',
  ],
  MedicationRequest: [
    'resourceType',
    'id',
    'status',
    'intent',
    'medicationCodeableConcept',
    'medicationReference',
    'subject',
    'authoredOn',
    'dosageInstruction',
    'dispenseRequest',
  ],
  Medication: ['resourceType', 'id', 'code'],
  Observation: [
    'resourceType',
    'id',
    'status',
    'category',
    'code',
    'subject',
    'effectiveDateTime',
    'issued',
    'valueQuantity',
    'valueCodeableConcept',
    'valueString',
    'interpretation',
    'referenceRange',
    'component',
  ],
};

export const SIZE_BUDGET_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_LABS_PER_CODE = 20;
const DEFAULT_MAX_MEDS_PER_CODE = 5;

/** @param {string} value @param {string} flag */
function parsePositiveInteger(value, flag) {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`${flag} must be a positive integer, got "${value}"`);
  }
  return parsed;
}
const OBSERVATION_CATEGORY_SYSTEM = 'http://terminology.hl7.org/CodeSystem/observation-category';
const CONDITION_CLINICAL_SYSTEM = 'http://terminology.hl7.org/CodeSystem/condition-clinical';
// FHIR R4 `id` datatype. Ids become file names, so anything else is rejected.
const FHIR_ID_PATTERN = /^[A-Za-z0-9\-.]{1,64}$/;

/** @param {Record<string, unknown>} resource */
export function pickAllowedFields(resource) {
  const allowed =
    FIELD_ALLOWLIST[/** @type {keyof typeof FIELD_ALLOWLIST} */ (resource.resourceType)];
  if (!allowed) return null;
  /** @type {Record<string, unknown>} */
  const slim = {};
  for (const field of allowed) {
    if (resource[field] !== undefined) slim[field] = resource[field];
  }
  return slim;
}

/** Synthea appends digits to generated names ("Abe604"); strip them so names read naturally.
 *  @param {string} value */
export function stripDigits(value) {
  return value
    .replace(/\d+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** @param {any} patient */
export function cleanPatientNames(patient) {
  if (!Array.isArray(patient.name)) return patient;
  return {
    ...patient,
    name: patient.name.map((/** @type {any} */ name) => ({
      ...(name.use ? { use: name.use } : {}),
      ...(typeof name.family === 'string' ? { family: stripDigits(name.family) } : {}),
      ...(Array.isArray(name.given)
        ? {
            given: name.given
              .filter((/** @type {unknown} */ g) => typeof g === 'string')
              .map(stripDigits),
          }
        : {}),
      ...(Array.isArray(name.prefix) ? { prefix: name.prefix } : {}),
    })),
  };
}

/** "Given Family" from the official name (or the first one). @param {any} patient */
export function displayName(patient) {
  const names = Array.isArray(patient.name) ? patient.name : [];
  const name = names.find((/** @type {any} */ n) => n.use === 'official') ?? names[0];
  const parts = [...(name?.given ?? []), name?.family].filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : 'Unnamed patient';
}

/** @param {any} observation */
export function isLaboratoryObservation(observation) {
  return (observation.category ?? []).some((/** @type {any} */ category) =>
    (category.coding ?? []).some(
      (/** @type {any} */ coding) =>
        coding.code === 'laboratory' &&
        (coding.system === undefined || coding.system === OBSERVATION_CATEGORY_SYSTEM),
    ),
  );
}

/** @param {any} condition */
export function isActiveCondition(condition) {
  return (condition.clinicalStatus?.coding ?? []).some(
    (/** @type {any} */ coding) =>
      coding.code === 'active' &&
      (coding.system === undefined || coding.system === CONDITION_CLINICAL_SYSTEM),
  );
}

/** "system|code" of a CodeableConcept's first coding, or null when uncoded.
 *  @param {any} concept */
function codingKey(concept) {
  const coding = concept?.coding?.[0];
  return coding ? `${coding.system ?? ''}|${coding.code ?? ''}` : null;
}

/** @param {any} observation */
export const labCodeKey = (observation) => codingKey(observation.code) ?? '(uncoded)';

/** Same medicine = same RxNorm coding, or the same referenced Medication resource.
 *  @param {any} request */
export const medicationCodeKey = (request) =>
  codingKey(request.medicationCodeableConcept) ??
  request.medicationReference?.reference ??
  '(uncoded)';

/**
 * Caps how many resources are kept per code, newest first. With `keepEarliest`, the oldest
 * one is always kept as well, so a medicine's true start date survives the cap.
 * @param {any[]} resources
 * @param {{ maxPerCode: number, getCodeKey: (resource: any) => string,
 *           getDate: (resource: any) => string | undefined, keepEarliest?: boolean }} options
 * @returns {any[]}
 */
export function capPerCode(resources, { maxPerCode, getCodeKey, getDate, keepEarliest = false }) {
  /** @type {Map<string, any[]>} */
  const byCode = new Map();
  for (const resource of resources) {
    const key = getCodeKey(resource);
    const group = byCode.get(key);
    if (group) group.push(resource);
    else byCode.set(key, [resource]);
  }
  const kept = [];
  for (const group of byCode.values()) {
    group.sort((a, b) => String(getDate(b) ?? '').localeCompare(String(getDate(a) ?? '')));
    if (keepEarliest && group.length > maxPerCode) {
      kept.push(...group.slice(0, Math.max(maxPerCode - 1, 0)), group[group.length - 1]);
    } else {
      kept.push(...group.slice(0, maxPerCode));
    }
  }
  return kept;
}

/**
 * Turns one raw Synthea bundle into a slim collection bundle plus its index entry.
 * Returns null when the bundle holds no single valid Patient (e.g. hospital/practitioner files).
 * @param {any} rawBundle
 * @param {{ maxLabsPerCode: number, maxMedicationRequestsPerCode: number }} options
 */
export function slimBundle(rawBundle, { maxLabsPerCode, maxMedicationRequestsPerCode }) {
  if (rawBundle?.resourceType !== 'Bundle' || !Array.isArray(rawBundle.entry)) return null;
  const entries = rawBundle.entry.filter((/** @type {any} */ e) => e?.resource?.resourceType);

  const patientEntries = entries.filter(
    (/** @type {any} */ e) => e.resource.resourceType === 'Patient',
  );
  if (patientEntries.length !== 1) return null;
  const patientEntry = patientEntries[0];
  if (!FHIR_ID_PATTERN.test(patientEntry.resource.id ?? '')) return null;

  /** @param {string} type */
  const ofType = (type) =>
    entries.filter((/** @type {any} */ e) => e.resource.resourceType === type);
  const conditions = ofType('Condition');
  const labs = capPerCode(
    ofType('Observation')
      .map((/** @type {any} */ e) => e.resource)
      .filter(isLaboratoryObservation),
    {
      maxPerCode: maxLabsPerCode,
      getCodeKey: labCodeKey,
      getDate: (observation) => observation.effectiveDateTime,
    },
  );
  // Synthea writes a new MedicationRequest for every refill (one patient has 1,698 for 12
  // medicines). Keep the first (true start date) plus the newest few per medicine.
  const medicationRequests = capPerCode(
    ofType('MedicationRequest').map((/** @type {any} */ e) => e.resource),
    {
      maxPerCode: maxMedicationRequestsPerCode,
      getCodeKey: medicationCodeKey,
      getDate: (request) => request.authoredOn,
      keepEarliest: true,
    },
  );
  const keptIds = new Set([...labs, ...medicationRequests].map((resource) => resource.id));

  // Keep only Medication resources a kept MedicationRequest actually references.
  const referencedMedications = new Set(
    medicationRequests.map((request) => request.medicationReference?.reference).filter(Boolean),
  );
  const medications = ofType('Medication').filter(
    (/** @type {any} */ e) =>
      referencedMedications.has(e.fullUrl) ||
      referencedMedications.has(`Medication/${e.resource.id}`),
  );

  const patient = cleanPatientNames(pickAllowedFields(patientEntry.resource));
  const keptEntries = [
    { fullUrl: patientEntry.fullUrl, resource: patient },
    ...[
      ...conditions,
      ...ofType('MedicationRequest').filter((/** @type {any} */ e) => keptIds.has(e.resource.id)),
      ...medications,
      ...ofType('Observation').filter((/** @type {any} */ e) => keptIds.has(e.resource.id)),
    ].map((/** @type {any} */ e) => ({
      fullUrl: e.fullUrl,
      resource: pickAllowedFields(e.resource),
    })),
  ];

  return {
    bundle: { resourceType: 'Bundle', type: 'collection', entry: keptEntries },
    indexEntry: {
      id: patient.id,
      name: displayName(patient),
      birthDate: patient.birthDate ?? null,
      gender: patient.gender ?? null,
      activeConditionCount: conditions.filter((/** @type {any} */ e) =>
        isActiveCondition(e.resource),
      ).length,
    },
  };
}

async function main() {
  const { values } = parseArgs({
    options: {
      input: { type: 'string', default: 'output/fhir' },
      output: { type: 'string', default: 'public/data/patients' },
      'max-patients': { type: 'string', default: '15' },
      'max-labs-per-code': { type: 'string', default: String(DEFAULT_MAX_LABS_PER_CODE) },
      'max-meds-per-code': { type: 'string', default: String(DEFAULT_MAX_MEDS_PER_CODE) },
    },
  });
  const maxPatients = parsePositiveInteger(values['max-patients'], '--max-patients');
  const maxLabsPerCode = parsePositiveInteger(values['max-labs-per-code'], '--max-labs-per-code');
  const maxMedicationRequestsPerCode = parsePositiveInteger(
    values['max-meds-per-code'],
    '--max-meds-per-code',
  );
  const inputDir = resolve(values.input);
  const outputDir = resolve(values.output);

  let fileNames;
  try {
    fileNames = (await readdir(inputDir)).filter((name) => name.endsWith('.json')).sort();
  } catch {
    throw new Error(`Input folder not found: ${inputDir}. Run Synthea first (see README).`);
  }

  /** @type {{ bundle: any, indexEntry: any }[]} */
  const results = [];
  let skipped = 0;
  for (const fileName of fileNames) {
    let raw;
    try {
      raw = JSON.parse(await readFile(join(inputDir, fileName), 'utf8'));
    } catch (error) {
      console.warn(
        `Skipping ${fileName}: not valid JSON (${/** @type {Error} */ (error).message})`,
      );
      skipped += 1;
      continue;
    }
    const result = slimBundle(raw, { maxLabsPerCode, maxMedicationRequestsPerCode });
    if (result) results.push(result);
    else skipped += 1;
  }
  if (results.length === 0) throw new Error(`No patient bundles found in ${inputDir}`);

  // Deterministic pick: sort by id so reruns on the same Synthea output choose the same patients.
  results.sort((a, b) => a.indexEntry.id.localeCompare(b.indexEntry.id));
  const selected = results.slice(0, maxPatients);

  /** @type {{ fileName: string, json: string }[]} */
  const files = selected.map(({ bundle, indexEntry }) => ({
    fileName: `${indexEntry.id}.json`,
    json: JSON.stringify(bundle),
  }));
  const index = selected
    .map(({ indexEntry }) => indexEntry)
    .sort((a, b) => a.name.localeCompare(b.name));
  files.push({ fileName: 'index.json', json: `${JSON.stringify(index, null, 2)}\n` });

  // Check the budget before touching the output folder, so a failed run leaves the
  // previously committed data intact.
  const totalBytes = files.reduce((sum, file) => sum + Buffer.byteLength(file.json), 0);
  const megabytes = (totalBytes / 1024 / 1024).toFixed(2);
  if (totalBytes > SIZE_BUDGET_BYTES) {
    throw new Error(
      `Output would be ${megabytes} MB, over the 5 MB budget; nothing was written. ` +
        'Lower --max-labs-per-code, --max-meds-per-code or --max-patients.',
    );
  }

  // Remove previous .json output so dropped patients never linger. Only .json files are
  // deleted (never the folder itself), so a mistyped --output cannot wipe a directory tree.
  await mkdir(outputDir, { recursive: true });
  for (const name of await readdir(outputDir)) {
    if (name.endsWith('.json')) await rm(join(outputDir, name));
  }
  for (const { fileName, json } of files) await writeFile(join(outputDir, fileName), json);

  console.log(
    `Wrote ${selected.length} patients (${skipped} non-patient or invalid files skipped, ` +
      `${results.length - selected.length} patients over the limit) — ${megabytes} MB to ${outputDir}`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`slim-bundles failed: ${error.message}`);
    process.exitCode = 1;
  });
}
