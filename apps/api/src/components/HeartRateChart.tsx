import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { HeartRateTooltip } from "./HeartRateTooltip";
import { formatTimeTick } from "../utils/format";

type HeartRatePoint = {
  time: number;
  bpm: number;
};

type Props = {
  data: HeartRatePoint[];
};

export default function HeartRateChart({ data }: Props) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ left: 8, right: 20 }}>
        <defs>
          <linearGradient id="lineGradient" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#0e9488" />
            <stop offset="100%" stopColor="#4c7dff" />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="4 6" stroke="#e6e0d8" />
        <XAxis
          dataKey="time"
          type="number"
          domain={["dataMin", "dataMax"]}
          tickFormatter={formatTimeTick}
          tick={{ fill: "#6b6b6b", fontSize: 12 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          tick={{ fill: "#6b6b6b", fontSize: 12 }}
          domain={["dataMin - 5", "dataMax + 5"]}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip content={<HeartRateTooltip />} />
        <Line
          type="monotone"
          dataKey="bpm"
          stroke="url(#lineGradient)"
          strokeWidth={3}
          dot={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
