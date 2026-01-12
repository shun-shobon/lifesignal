import type { InferSelectModel } from "drizzle-orm";

import { sleepSamples } from "../db/schema";
import {
  clipInterval,
  isAsleepStage,
  isStageKey,
  mergeIntervals,
  mergeStageIntervals,
  type Interval,
  type StageInterval,
} from "../utils/intervals";
import { addDays, formatDateKey } from "../utils/timeZone";

export type SleepRow = InferSelectModel<typeof sleepSamples>;

type StageMinutes = {
  inBed: number;
  awake: number;
  asleepCore: number;
  asleepDeep: number;
  asleepREM: number;
  asleepUnspecified: number;
  unknown: number;
};

export const buildSleepTodayResponse = (
  rows: readonly SleepRow[],
  dayStart: Date,
  dayEnd: Date,
  timeZone: string,
) => {
  const dateKey = formatDateKey(dayStart, timeZone);

  const intervals = rows
    .filter((row) => isAsleepStage(row.stage))
    .map((row) =>
      clipInterval(
        new Date(row.startAt),
        new Date(row.endAt),
        dayStart,
        dayEnd,
      ),
    )
    .filter((interval): interval is Interval => interval !== null);

  const merged = mergeIntervals(intervals);
  const totalMinutes = Math.round(
    merged.reduce(
      (sum, interval) =>
        sum + (interval.end.getTime() - interval.start.getTime()),
      0,
    ) / 60000,
  );

  const sleepStart = merged[0]?.start ?? null;
  const sleepEnd = merged[merged.length - 1]?.end ?? null;
  const stageMinutes: StageMinutes = {
    inBed: 0,
    awake: 0,
    asleepCore: 0,
    asleepDeep: 0,
    asleepREM: 0,
    asleepUnspecified: 0,
    unknown: 0,
  };

  rows.forEach((row) => {
    const clipped = clipInterval(
      new Date(row.startAt),
      new Date(row.endAt),
      dayStart,
      dayEnd,
    );
    if (!clipped) {
      return;
    }
    const minutes = Math.max(
      0,
      Math.round((clipped.end.getTime() - clipped.start.getTime()) / 60000),
    );
    if (minutes <= 0) {
      return;
    }
    const key = isStageKey(row.stage) ? row.stage : "unknown";
    stageMinutes[key] += minutes;
  });

  return {
    date_key: dateKey,
    range_start: dayStart.toISOString(),
    range_end: dayEnd.toISOString(),
    total_minutes: totalMinutes,
    sleep_start: sleepStart ? sleepStart.toISOString() : null,
    sleep_end: sleepEnd ? sleepEnd.toISOString() : null,
    stage_minutes: stageMinutes,
  };
};

export const buildSleepWeekResponse = (
  rows: readonly SleepRow[],
  weekStart: Date,
  timeZone: string,
) => {
  const days = Array.from({ length: 7 }, (_, index) => {
    const rangeStart = addDays(weekStart, index);
    const rangeEnd = addDays(rangeStart, 1);
    return {
      date_key: formatDateKey(rangeStart, timeZone),
      range_start: rangeStart,
      range_end: rangeEnd,
      intervals: [] as StageInterval[],
    };
  });

  rows.forEach((row) => {
    const sampleStart = new Date(row.startAt);
    const sampleEnd = new Date(row.endAt);
    days.forEach((day) => {
      const clipped = clipInterval(
        sampleStart,
        sampleEnd,
        day.range_start,
        day.range_end,
      );
      if (clipped) {
        const stage = isStageKey(row.stage) ? row.stage : "unknown";
        day.intervals.push({ ...clipped, stage });
      }
    });
  });

  return {
    days: days.map((day) => {
      const merged = mergeStageIntervals(day.intervals).map((interval) => ({
        start_at: interval.start.toISOString(),
        end_at: interval.end.toISOString(),
        stage: isStageKey(interval.stage) ? interval.stage : "unknown",
      }));
      return {
        date_key: day.date_key,
        range_start: day.range_start.toISOString(),
        range_end: day.range_end.toISOString(),
        intervals: merged,
      };
    }),
  };
};
