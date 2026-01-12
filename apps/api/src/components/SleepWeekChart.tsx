import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from "recharts";

import type { SleepChartDatum } from "../types/dashboard";
import { formatSleepHourTick } from "../utils/format";
import { SleepBarShape } from "./SleepBarShape";

type Props = {
  data: SleepChartDatum[];
};

export default function SleepWeekChart({ data }: Props) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={data}
        layout="vertical"
        margin={{ left: 8, right: 16, top: 8, bottom: 8 }}
        barCategoryGap={16}
      >
        <XAxis
          type="number"
          domain={[0, 24]}
          ticks={[0, 6, 12, 18, 24]}
          tickFormatter={formatSleepHourTick}
          tick={{ fill: "#6b6b6b", fontSize: 12 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          yAxisId="left"
          type="category"
          dataKey="label"
          tick={{ fill: "#6b6b6b", fontSize: 10 }}
          width={16}
          axisLine={false}
          tickLine={false}
        />
        <Bar
          dataKey="total"
          barSize={30}
          shape={<SleepBarShape />}
          yAxisId="left"
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
