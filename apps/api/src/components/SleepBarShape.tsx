import { sleepStageMeta } from "../constants/sleepStages";
import type { SleepChartDatum } from "../types/dashboard";

export const SleepBarShape = (props: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: SleepChartDatum;
}) => {
  const x = props.x ?? 0;
  const y = props.y ?? 0;
  const width = props.width ?? 0;
  const height = props.height ?? 0;
  const payload = props.payload;

  const trackHeight = Math.min(height, 28);
  const trackY = y + (height - trackHeight) / 2;
  const radius = 0;

  if (!payload) {
    return null;
  }

  const stageColors = Object.fromEntries(
    sleepStageMeta.map((item) => [item.key, item.color]),
  );
  const intervals = payload.intervals ?? [];
  return (
    <g>
      <rect
        x={x}
        y={trackY}
        width={width}
        height={trackHeight}
        rx={radius}
        fill="rgba(20, 138, 122, 0.08)"
        stroke="rgba(20, 138, 122, 0.2)"
      />
      {intervals.length === 0 ? (
        <text
          x={x + width / 2}
          y={trackY + trackHeight / 2 + 4}
          textAnchor="middle"
          fontSize={12}
          fill="#6b6b6b"
        >
          --
        </text>
      ) : (
        intervals.map((interval, index) => {
          const left = x + (interval.start / 24) * width;
          const span = Math.max(
            2,
            ((interval.end - interval.start) / 24) * width,
          );
          const color = stageColors[interval.stage] ?? "#d4d4d8";
          return (
            <rect
              key={`${payload.dateKey}-${index}`}
              x={left}
              y={trackY + 2}
              width={span}
              height={trackHeight - 4}
              rx={0}
              fill={color}
            />
          );
        })
      )}
    </g>
  );
};
