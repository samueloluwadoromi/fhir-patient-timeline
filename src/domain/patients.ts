import type { PatientSummary } from './types';

/** Case-insensitive name search shared by the patient list page and the side panel. */
export function filterPatientsByName(patients: PatientSummary[], query: string): PatientSummary[] {
  const normalized = query.trim().toLowerCase();
  return normalized
    ? patients.filter((patient) => patient.name.toLowerCase().includes(normalized))
    : patients;
}
