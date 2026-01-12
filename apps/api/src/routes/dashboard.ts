import { Hono } from "hono";
import {
  HeartRateSeriesResponseSchema,
  SleepTodayResponseSchema,
  SleepWeekResponseSchema,
} from "@lifesignal/schema";

import type { Env } from "../types";
import { getDb } from "../services/db";
import { fetchHeartRateSeries } from "../services/heartRateService";
import {
  buildSleepTodayResponse,
  buildSleepWeekResponse,
} from "../services/sleepAggregation";
import { fetchSleepSamplesBetween } from "../services/sleepService";
import {
  addDays,
  DAY_MS,
  getSleepDayStart,
  getSleepTodayStart,
  parseIsoDate,
  resolveTimeZone,
} from "../utils/timeZone";

export const registerDashboardRoutes = (api: Hono<{ Bindings: Env }>) => {
  api.get("/dashboard/heart-rate", async (c) => {
    const toParam = parseIsoDate(c.req.query("to"));
    const to = toParam ?? new Date();
    const fromParam = parseIsoDate(c.req.query("from"));
    const from = fromParam ?? new Date(to.getTime() - DAY_MS);

    if (!to || !from) {
      return c.json({ error: "invalid_range" }, 400);
    }

    const db = getDb(c.env);
    const rows = await fetchHeartRateSeries(db, from, to);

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
    const dayStart = getSleepTodayStart(now, timeZone);
    const dayEnd = addDays(dayStart, 1);

    const db = getDb(c.env);
    const rows = await fetchSleepSamplesBetween(db, dayStart, dayEnd);

    const response = buildSleepTodayResponse(rows, dayStart, dayEnd, timeZone);
    SleepTodayResponseSchema.parse(response);
    return c.json(response);
  });

  api.get("/dashboard/sleep/week", async (c) => {
    const timeZone = resolveTimeZone(c.req.query("tz"));
    const now = new Date();
    const dayStart = getSleepDayStart(now, timeZone);
    const weekStart = addDays(dayStart, -6);
    const weekEnd = addDays(dayStart, 1);

    const db = getDb(c.env);
    const rows = await fetchSleepSamplesBetween(db, weekStart, weekEnd);

    const response = buildSleepWeekResponse(rows, weekStart, timeZone);
    SleepWeekResponseSchema.parse(response);
    return c.json(response);
  });
};
