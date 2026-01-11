export type SleepChartDatum = {
  dateKey: string;
  label: string;
  endLabel: string;
  total: number;
  intervals: { start: number; end: number; stage: string }[];
};
