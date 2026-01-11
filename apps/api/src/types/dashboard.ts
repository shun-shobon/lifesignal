export type SleepChartDatum = {
  dateKey: string;
  label: string;
  total: number;
  intervals: { start: number; end: number; stage: string }[];
};
