import { Hono } from "hono";
import { cors } from "hono/cors";
import { and, asc, gt, gte, inArray, lt, lte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import {
  HeartRateSeriesResponseSchema,
  HeartRateUploadSchema,
  PruneRequestSchema,
  PruneResponseSchema,
  SleepTodayResponseSchema,
  SleepUploadSchema,
  SleepWeekResponseSchema,
} from "@health/schema";

import { heartRateSamples, sleepSamples } from "./db/schema";

type Env = {
  DB: D1Database;
  ASSETS: Fetcher;
};

type Interval = {
  start: Date;
  end: Date;
};

type StageInterval = Interval & {
  stage: string;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const SLEEP_DAY_START_HOUR = 18;
const DEFAULT_TIME_ZONE = "Asia/Tokyo";
const MAX_SQL_VARIABLES = 999;
const HEART_RATE_COLUMNS = 7;
const SLEEP_COLUMNS = 7;
const SAFE_BATCH_SIZE = 100;

const api = new Hono<{ Bindings: Env }>().basePath("/api");

api.use("*", cors({ origin: "*" }));

const resolveTimeZone = (value: string | undefined) => {
  if (!value) {
    return DEFAULT_TIME_ZONE;
  }
  try {
    Intl.DateTimeFormat("en-US", { timeZone: value }).format();
    return value;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
};

const getLocalParts = (date: Date, timeZone: string) => {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: get("hour"),
    minute: get("minute"),
    second: get("second"),
  };
};

const getTimeZoneOffset = (date: Date, timeZone: string) => {
  const local = getLocalParts(date, timeZone);
  const asUTC = Date.UTC(
    local.year,
    local.month - 1,
    local.day,
    local.hour,
    local.minute,
    local.second
  );
  return asUTC - date.getTime();
};

const makeDateInTimeZone = (
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  timeZone: string
) => {
  const utcDate = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  const offset = getTimeZoneOffset(utcDate, timeZone);
  return new Date(utcDate.getTime() - offset);
};

const addDays = (date: Date, days: number) =>
  new Date(date.getTime() + days * DAY_MS);

const formatDateKey = (date: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);

const getSleepDayStart = (date: Date, timeZone: string) => {
  const local = getLocalParts(date, timeZone);
  const base = makeDateInTimeZone(
    local.year,
    local.month,
    local.day,
    SLEEP_DAY_START_HOUR,
    0,
    0,
    timeZone
  );
  if (local.hour < SLEEP_DAY_START_HOUR) {
    return addDays(base, -1);
  }
  return base;
};

const parseIsoDate = (value: string | undefined) => {
  if (!value) {
    return null;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed;
};

const isAsleepStage = (stage: string) => stage.startsWith("asleep");
const isStageKey = (stage: string) =>
  stage === "inBed" ||
  stage === "awake" ||
  stage === "asleepCore" ||
  stage === "asleepDeep" ||
  stage === "asleepREM" ||
  stage === "asleepUnspecified";

const clipInterval = (
  start: Date,
  end: Date,
  rangeStart: Date,
  rangeEnd: Date
): Interval | null => {
  const clippedStart = start < rangeStart ? rangeStart : start;
  const clippedEnd = end > rangeEnd ? rangeEnd : end;
  if (clippedEnd <= clippedStart) {
    return null;
  }
  return { start: clippedStart, end: clippedEnd };
};

const mergeIntervals = (intervals: Interval[]) => {
  if (intervals.length === 0) {
    return [];
  }
  const sorted = [...intervals].sort(
    (a, b) => a.start.getTime() - b.start.getTime()
  );
  const merged: Interval[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i += 1) {
    const current = sorted[i];
    const last = merged[merged.length - 1];
    if (current.start.getTime() <= last.end.getTime()) {
      last.end = new Date(
        Math.max(last.end.getTime(), current.end.getTime())
      );
    } else {
      merged.push({ ...current });
    }
  }
  return merged;
};

const mergeStageIntervals = (intervals: StageInterval[]) => {
  if (intervals.length === 0) {
    return [];
  }
  const sorted = [...intervals].sort(
    (a, b) => a.start.getTime() - b.start.getTime()
  );
  const merged: StageInterval[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i += 1) {
    const current = sorted[i];
    const last = merged[merged.length - 1];
    if (
      current.stage === last.stage &&
      current.start.getTime() <= last.end.getTime()
    ) {
      last.end = new Date(
        Math.max(last.end.getTime(), current.end.getTime())
      );
    } else {
      merged.push({ ...current });
    }
  }
  return merged;
};

const getChanges = (result: unknown) => {
  if (result && typeof result === "object") {
    const record = result as { rowsAffected?: number; changes?: number };
    if (typeof record.rowsAffected === "number") {
      return record.rowsAffected;
    }
    if (typeof record.changes === "number") {
      return record.changes;
    }
  }
  return 0;
};

const isSqlVariableError = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("too many SQL variables");
};

const runInBatches = async <T,>(
  items: readonly T[],
  initialBatchSize: number,
  runner: (batch: T[]) => Promise<void>
) => {
  if (items.length === 0) {
    return;
  }
  let batchSize = Math.max(1, initialBatchSize);
  let index = 0;
  while (index < items.length) {
    const batch = items.slice(index, index + batchSize);
    try {
      await runner(batch);
      index += batch.length;
    } catch (error) {
      if (isSqlVariableError(error) && batchSize > 1) {
        batchSize = Math.max(1, Math.floor(batchSize / 2));
        continue;
      }
      throw error;
    }
  }
};

const computeBatchSize = (columnsPerRow: number) => {
  const maxRows = Math.floor(MAX_SQL_VARIABLES / columnsPerRow);
  if (!Number.isFinite(maxRows) || maxRows <= 0) {
    return SAFE_BATCH_SIZE;
  }
  return Math.min(maxRows, SAFE_BATCH_SIZE);
};

api.get("/health", (c) => c.json({ status: "ok" }));

api.post("/admin/prune", async (c) => {
  const payload = await c.req.json().catch(() => null);
  const parsed = PruneRequestSchema.safeParse(payload);
  if (!parsed.success) {
    return c.json({ error: "invalid_payload" }, 400);
  }
  const cutoff = new Date(Date.now() - parsed.data.older_than_days * DAY_MS);
  const cutoffIso = cutoff.toISOString();
  const db = drizzle(c.env.DB);

  const heartRateResult = await db
    .delete(heartRateSamples)
    .where(lt(heartRateSamples.endAt, cutoffIso));
  const sleepResult = await db
    .delete(sleepSamples)
    .where(lt(sleepSamples.endAt, cutoffIso));

  const response = {
    cutoff: cutoffIso,
    deleted: {
      heart_rate: getChanges(heartRateResult),
      sleep: getChanges(sleepResult),
    },
  };

  PruneResponseSchema.parse(response);
  return c.json(response);
});

api.post("/health/heart-rate", async (c) => {
  const payload = await c.req.json().catch(() => null);
  const parsed = HeartRateUploadSchema.safeParse(payload);
  if (!parsed.success) {
    return c.json({ error: "invalid_payload" }, 400);
  }
  const db = drizzle(c.env.DB);
  const now = new Date().toISOString();
  const rows = parsed.data.samples.map((sample) => ({
    sampleId: sample.sample_id,
    startAt: sample.start_at,
    endAt: sample.end_at,
    bpm: sample.bpm,
    sourceId: sample.source_id ?? null,
    device: sample.device ? JSON.stringify(sample.device) : null,
    createdAt: now,
  }));

  if (rows.length > 0) {
    const batchSize = computeBatchSize(HEART_RATE_COLUMNS);
    await runInBatches(rows, batchSize, async (batch) => {
      await db
        .insert(heartRateSamples)
        .values([...batch])
        .onConflictDoNothing({ target: heartRateSamples.sampleId });
    });
  }

  if (parsed.data.deleted_samples.length > 0) {
    const deletedIds = parsed.data.deleted_samples.map((item) => item.sample_id);
    const batchSize = Math.min(MAX_SQL_VARIABLES, SAFE_BATCH_SIZE);
    await runInBatches(deletedIds, batchSize, async (batch) => {
      await db
        .delete(heartRateSamples)
        .where(inArray(heartRateSamples.sampleId, [...batch]));
    });
  }

  return c.json({ inserted: rows.length, deleted: parsed.data.deleted_samples.length });
});

api.post("/health/sleep", async (c) => {
  const payload = await c.req.json().catch(() => null);
  const parsed = SleepUploadSchema.safeParse(payload);
  if (!parsed.success) {
    return c.json({ error: "invalid_payload" }, 400);
  }
  const db = drizzle(c.env.DB);
  const now = new Date().toISOString();
  const rows = parsed.data.samples.map((sample) => ({
    sampleId: sample.sample_id,
    startAt: sample.start_at,
    endAt: sample.end_at,
    stage: sample.stage,
    sourceId: sample.source_id ?? null,
    device: sample.device ? JSON.stringify(sample.device) : null,
    createdAt: now,
  }));

  if (rows.length > 0) {
    const batchSize = computeBatchSize(SLEEP_COLUMNS);
    await runInBatches(rows, batchSize, async (batch) => {
      await db
        .insert(sleepSamples)
        .values([...batch])
        .onConflictDoNothing({ target: sleepSamples.sampleId });
    });
  }

  if (parsed.data.deleted_samples.length > 0) {
    const deletedIds = parsed.data.deleted_samples.map((item) => item.sample_id);
    const batchSize = Math.min(MAX_SQL_VARIABLES, SAFE_BATCH_SIZE);
    await runInBatches(deletedIds, batchSize, async (batch) => {
      await db
        .delete(sleepSamples)
        .where(inArray(sleepSamples.sampleId, [...batch]));
    });
  }

  return c.json({ inserted: rows.length, deleted: parsed.data.deleted_samples.length });
});

api.get("/dashboard/heart-rate", async (c) => {
  const toParam = parseIsoDate(c.req.query("to"));
  const to = toParam ?? new Date();
  const fromParam = parseIsoDate(c.req.query("from"));
  const from = fromParam ?? new Date(to.getTime() - DAY_MS);

  if (!to || !from) {
    return c.json({ error: "invalid_range" }, 400);
  }

  const db = drizzle(c.env.DB);
  const rows = await db
    .select()
    .from(heartRateSamples)
    .where(
      and(
        gte(heartRateSamples.startAt, from.toISOString()),
        lte(heartRateSamples.startAt, to.toISOString())
      )
    )
    .orderBy(asc(heartRateSamples.startAt));

  const response = {
    from: from.toISOString(),
    to: to.toISOString(),
    points: rows.map((row) => ({
      start_at: row.startAt,
      end_at: row.endAt,
      bpm: row.bpm,
    })),
  };

  HeartRateSeriesResponseSchema.parse(response);
  return c.json(response);
});

api.get("/dashboard/sleep/today", async (c) => {
  const timeZone = resolveTimeZone(c.req.query("tz"));
  const now = new Date();
  const dayStart = getSleepDayStart(now, timeZone);
  const dayEnd = addDays(dayStart, 1);
  const dateKey = formatDateKey(new Date(dayEnd.getTime() - 1), timeZone);

  const db = drizzle(c.env.DB);
  const rows = await db
    .select()
    .from(sleepSamples)
    .where(
      and(
        lt(sleepSamples.startAt, dayEnd.toISOString()),
        gt(sleepSamples.endAt, dayStart.toISOString())
      )
    )
    .orderBy(asc(sleepSamples.startAt));

  const intervals = rows
    .filter((row) => isAsleepStage(row.stage))
    .map((row) =>
      clipInterval(
        new Date(row.startAt),
        new Date(row.endAt),
        dayStart,
        dayEnd
      )
    )
    .filter((interval): interval is Interval => interval !== null);

  const merged = mergeIntervals(intervals);
  const totalMinutes = Math.round(
    merged.reduce(
      (sum, interval) => sum + (interval.end.getTime() - interval.start.getTime()),
      0
    ) / 60000
  );

  const sleepStart = merged[0]?.start ?? null;
  const sleepEnd = merged[merged.length - 1]?.end ?? null;
  const stageMinutes = {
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
      dayEnd
    );
    if (!clipped) {
      return;
    }
    const minutes = Math.max(
      0,
      Math.round((clipped.end.getTime() - clipped.start.getTime()) / 60000)
    );
    if (minutes <= 0) {
      return;
    }
    const key = isStageKey(row.stage) ? row.stage : "unknown";
    stageMinutes[key] += minutes;
  });

  const response = {
    date_key: dateKey,
    range_start: dayStart.toISOString(),
    range_end: dayEnd.toISOString(),
    total_minutes: totalMinutes,
    sleep_start: sleepStart ? sleepStart.toISOString() : null,
    sleep_end: sleepEnd ? sleepEnd.toISOString() : null,
    stage_minutes: stageMinutes,
  };

  SleepTodayResponseSchema.parse(response);
  return c.json(response);
});

api.get("/dashboard/sleep/week", async (c) => {
  const timeZone = resolveTimeZone(c.req.query("tz"));
  const now = new Date();
  const dayStart = getSleepDayStart(now, timeZone);
  const weekStart = addDays(dayStart, -6);
  const weekEnd = addDays(dayStart, 1);

  const db = drizzle(c.env.DB);
  const rows = await db
    .select()
    .from(sleepSamples)
    .where(
      and(
        lt(sleepSamples.startAt, weekEnd.toISOString()),
        gt(sleepSamples.endAt, weekStart.toISOString())
      )
    )
    .orderBy(asc(sleepSamples.startAt));

  const days = Array.from({ length: 7 }, (_, index) => {
    const rangeStart = addDays(weekStart, index);
    const rangeEnd = addDays(rangeStart, 1);
    return {
      date_key: formatDateKey(new Date(rangeEnd.getTime() - 1), timeZone),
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
        day.range_end
      );
      if (clipped) {
        const stage = isStageKey(row.stage) ? row.stage : "unknown";
        day.intervals.push({ ...clipped, stage });
      }
    });
  });

  const response = {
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

  SleepWeekResponseSchema.parse(response);
  return c.json(response);
});

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return api.fetch(request, env, ctx);
    }
    return env.ASSETS.fetch(request);
  },
};
