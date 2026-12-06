import type { TrendPoint } from '../domain/trends';
import type { ReferenceRange } from '../domain/types';

const WIDTH = 120;
const HEIGHT = 32;
const PADDING = 4;

/**
 * A small hand-drawn trend line (no chart library, so the Overview stays light): points
 * spaced by date, the reference range as a band, and the latest point marked by its flag.
 * The label carries the meaning; the full chart and table are on the Trends section.
 */
export function Sparkline({
  points,
  range,
  label,
}: {
  points: TrendPoint[];
  range: ReferenceRange | null;
  label: string;
}) {
  const values = points.map((point) => point.value);
  const bounds = [...values, range?.low, range?.high].filter(
    (value): value is number => typeof value === 'number',
  );
  const low = Math.min(...bounds);
  const span = Math.max(...bounds) - low || 1;
  const first = points[0]?.time ?? 0;
  const timeSpan = (points[points.length - 1]?.time ?? 0) - first;
  const x = (time: number) =>
    timeSpan === 0 ? WIDTH / 2 : PADDING + ((time - first) / timeSpan) * (WIDTH - 2 * PADDING);
  const y = (value: number) => HEIGHT - PADDING - ((value - low) / span) * (HEIGHT - 2 * PADDING);
  const last = points[points.length - 1];
  const hasBand = range !== null && (range.low !== null || range.high !== null);
  const bandTop = range?.high != null ? y(range.high) : PADDING;
  const bandBottom = range?.low != null ? y(range.low) : HEIGHT - PADDING;

  return (
    <svg
      className="sparkline"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width={WIDTH}
      height={HEIGHT}
      role="img"
      aria-label={label}
    >
      {hasBand && (
        <rect
          className="sparkline-band"
          x={0}
          y={bandTop}
          width={WIDTH}
          height={Math.max(bandBottom - bandTop, 1)}
        />
      )}
      <polyline
        className="sparkline-line"
        points={points.map((point) => `${x(point.time)},${y(point.value)}`).join(' ')}
      />
      {last && (
        <circle
          className={`sparkline-dot sparkline-dot-${last.evaluation.flag}`}
          cx={x(last.time)}
          cy={y(last.value)}
          r={3}
        />
      )}
    </svg>
  );
}
