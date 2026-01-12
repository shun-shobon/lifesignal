export type Interval = {
  start: Date;
  end: Date;
};

export type StageInterval = Interval & {
  stage: string;
};

export const isAsleepStage = (stage: string) => stage.startsWith("asleep");

export const isStageKey = (stage: string) =>
  stage === "inBed" ||
  stage === "awake" ||
  stage === "asleepCore" ||
  stage === "asleepDeep" ||
  stage === "asleepREM" ||
  stage === "asleepUnspecified";

export const clipInterval = (
  start: Date,
  end: Date,
  rangeStart: Date,
  rangeEnd: Date,
): Interval | null => {
  const clippedStart = start < rangeStart ? rangeStart : start;
  const clippedEnd = end > rangeEnd ? rangeEnd : end;
  if (clippedEnd <= clippedStart) {
    return null;
  }
  return { start: clippedStart, end: clippedEnd };
};

export const mergeIntervals = (intervals: Interval[]) => {
  if (intervals.length === 0) {
    return [];
  }
  const sorted = [...intervals].sort(
    (a, b) => a.start.getTime() - b.start.getTime(),
  );
  const merged: Interval[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i += 1) {
    const current = sorted[i];
    const last = merged[merged.length - 1];
    if (current.start.getTime() <= last.end.getTime()) {
      last.end = new Date(Math.max(last.end.getTime(), current.end.getTime()));
    } else {
      merged.push({ ...current });
    }
  }
  return merged;
};

export const mergeStageIntervals = (intervals: StageInterval[]) => {
  if (intervals.length === 0) {
    return [];
  }
  const sorted = [...intervals].sort(
    (a, b) => a.start.getTime() - b.start.getTime(),
  );
  const merged: StageInterval[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i += 1) {
    const current = sorted[i];
    const last = merged[merged.length - 1];
    if (
      current.stage === last.stage &&
      current.start.getTime() <= last.end.getTime()
    ) {
      last.end = new Date(Math.max(last.end.getTime(), current.end.getTime()));
    } else {
      merged.push({ ...current });
    }
  }
  return merged;
};
