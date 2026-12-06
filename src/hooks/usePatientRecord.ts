import { useOutletContext } from 'react-router';
import type { PatientRecord } from '../domain/types';

/** The record PatientLayout loaded once; every record section reads it from here. */
export function usePatientRecord(): PatientRecord {
  return useOutletContext<PatientRecord>();
}
