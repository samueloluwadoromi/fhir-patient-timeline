// Recharts lives only in this module, which LabTrends loads lazily: the patient list never
// downloads the charting library.
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FLAG_LABELS } from '../clinical/flags';
import { formatFhirDate, formatMonthYear, formatNumber } from '../domain/format';
import {
  formatTrendValue,
  timeTicks,
  yTicks,
  type LabTrend,
  type TrendPoint,
} from '../domain/trends';

const CHART_HEIGHT = 300;
const MARKER_RADIUS = 5;

interface DotProps {
  cx?: number;
  cy?: number;
  payload?: TrendPoint;
}

/** Out-of-range points change shape (▲ high, ▼ low) as well as colour. */
function FlagDot({ cx, cy, payload }: DotProps) {
  if (cx === undefined || cy === undefined || !payload) return null;
  const { flag } = payload.evaluation;
  const size = MARKER_RADIUS + 1;
  if (flag === 'high') {
    return (
      <path
        className="trend-dot trend-dot-high"
        d={`M${cx},${cy - size} L${cx + size},${cy + size} L${cx - size},${cy + size} Z`}
      />
    );
  }
  if (flag === 'low') {
    return (
      <path
        className="trend-dot trend-dot-low"
        d={`M${cx},${cy + size} L${cx + size},${cy - size} L${cx - size},${cy - size} Z`}
      />
    );
  }
  return <circle className="trend-dot" cx={cx} cy={cy} r={MARKER_RADIUS} />;
}

interface TooltipProps {
  active?: boolean;
  payload?: { payload: TrendPoint }[];
  trend: LabTrend;
}

function TrendTooltip({ active, payload, trend }: TooltipProps) {
  const point = active ? payload?.[0]?.payload : undefined;
  if (!point) return null;
  return (
    <div className="trend-tooltip">
      <div>{formatFhirDate(point.effective)}</div>
      <strong>{formatTrendValue(trend, point.value)}</strong> ({FLAG_LABELS[point.evaluation.flag]})
    </div>
  );
}

export default function LabTrendChart({ trend }: { trend: LabTrend }) {
  const ticks = yTicks(trend);
  const domainMin = ticks[0];
  const domainMax = ticks[ticks.length - 1];
  const { range } = trend;
  return (
    <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
      <LineChart
        data={trend.points}
        margin={{ top: 12, right: 16, bottom: 4, left: 4 }}
        title={`${trend.concept.display} over time`}
      >
        <CartesianGrid className="trend-grid" vertical={false} />
        {range && (range.low !== null || range.high !== null) && (
          <ReferenceArea
            className="trend-band"
            y1={range.low ?? domainMin}
            y2={range.high ?? domainMax}
            ifOverflow="hidden"
          />
        )}
        <XAxis
          dataKey="time"
          type="number"
          scale="time"
          domain={['dataMin', 'dataMax']}
          ticks={timeTicks(trend)}
          tickFormatter={formatMonthYear}
          minTickGap={24}
          padding={{ left: 12, right: 12 }}
        />
        <YAxis
          domain={[domainMin, domainMax]}
          ticks={ticks}
          width={56}
          tickFormatter={(value: number) => formatNumber(value)}
        />
        <Tooltip content={<TrendTooltip trend={trend} />} />
        <Line
          className="trend-line"
          dataKey="value"
          type="linear"
          dot={<FlagDot />}
          activeDot={{ r: MARKER_RADIUS + 2 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
