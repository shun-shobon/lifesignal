export const sleepStageMeta = [
  { key: "asleepDeep", label: "Deep", color: "#0e9488" },
  { key: "asleepCore", label: "Core", color: "#1aa59a" },
  { key: "asleepREM", label: "REM", color: "#4c7dff" },
  { key: "asleepUnspecified", label: "Unspec", color: "#9aa4b2" },
  { key: "inBed", label: "In Bed", color: "#b8b1a4" },
  { key: "awake", label: "Awake", color: "#f4b183" },
  { key: "unknown", label: "Unknown", color: "#d4d4d8" },
] as const;

export type SleepStageKey = (typeof sleepStageMeta)[number]["key"];
