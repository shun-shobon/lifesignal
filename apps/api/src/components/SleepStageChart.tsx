import { Bar, BarChart, ResponsiveContainer, XAxis, YAxis } from "recharts";

type SleepStageItem = {
  key: string;
  color: string;
};

type Props = {
  data: Record<string, number | string>[];
  items: SleepStageItem[];
};

export default function SleepStageChart({ data, items }: Props) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout="vertical">
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="name" hide />
        {items.map((item) => (
          <Bar
            key={item.key}
            dataKey={item.key}
            stackId="sleep"
            fill={item.color}
            isAnimationActive={false}
            radius={[8, 8, 8, 8]}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
