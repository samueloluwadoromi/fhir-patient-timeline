import {
  FLAG_BASIS_NOTES,
  FLAG_LABELS,
  NOT_EVALUATED_REASON_LABELS,
  type LabFlagResult,
} from '../clinical/flags';

const FLAG_ICONS = { high: '▲', low: '▼', normal: '✓', 'not-evaluated': '–' } as const;

/** Flag shown as icon + text + colour, so meaning never depends on colour alone. */
export function FlagBadge({ result }: { result: LabFlagResult }) {
  return (
    <>
      <span className={`flag flag-${result.flag}`}>
        <span aria-hidden="true" className="flag-icon">
          {FLAG_ICONS[result.flag]}
        </span>
        {FLAG_LABELS[result.flag]}
      </span>
      {result.reason && (
        <span className="flag-reason">{NOT_EVALUATED_REASON_LABELS[result.reason]}</span>
      )}
      {result.basis && FLAG_BASIS_NOTES[result.basis] && (
        <span className="flag-reason">{FLAG_BASIS_NOTES[result.basis]}</span>
      )}
    </>
  );
}
