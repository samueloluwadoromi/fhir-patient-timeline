import type { CodedConcept } from '../domain/types';

const SYSTEM_NAMES: Record<string, string> = {
  'http://snomed.info/sct': 'SNOMED CT',
  'http://loinc.org': 'LOINC',
  'http://www.nlm.nih.gov/research/umls/rxnorm': 'RxNorm',
  'http://hl7.org/fhir/sid/icd-10': 'ICD-10',
  'http://hl7.org/fhir/sid/icd-10-cm': 'ICD-10-CM',
};

/** Code shown on expand. <details> is keyboard- and screen-reader-operable natively,
 *  unlike a hover tooltip. */
export function CodeDetails({ concept }: { concept: CodedConcept }) {
  if (!concept.code) return null;
  // Unknown systems (common on a public server) get a short label; the full system URI is
  // still shown once expanded, so nothing is hidden.
  const knownName = concept.system ? SYSTEM_NAMES[concept.system] : undefined;
  const systemName = knownName ?? 'Other';
  return (
    <details className="code-details">
      <summary>
        {systemName} code <span className="visually-hidden">for {concept.display}</span>
      </summary>
      <code>{concept.code}</code>
      {!knownName && concept.system && (
        <span className="code-system">
          {' '}
          in <code>{concept.system}</code>
        </span>
      )}
    </details>
  );
}
