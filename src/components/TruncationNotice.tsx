import type { RecordSection } from '../domain/types';

const SECTION_NAMES: Record<RecordSection, string> = {
  conditions: 'conditions',
  medications: 'medications',
  labs: 'lab results',
};

/** Says plainly when a live record is partial, so missing items are never mistaken for absent. */
export function TruncationNotice({ sections }: { sections: RecordSection[] }) {
  if (sections.length === 0) return null;
  const names = sections.map((section) => SECTION_NAMES[section]).join(', ');
  return (
    <p className="truncation-notice" role="note">
      <span aria-hidden="true">ℹ</span> This record is partial: the server had more {names} than
      this viewer loads, so only the newest are shown.
    </p>
  );
}
