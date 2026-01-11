import { Hono } from "hono";
import {
  HeartRateUploadSchema,
  SleepUploadSchema,
} from "@health/schema";

import type { Env } from "../types";
import { getDb } from "../services/db";
import {
  deleteHeartRateSamples,
  insertHeartRateSamples,
} from "../services/heartRateService";
import {
  deleteSleepSamples,
  insertSleepSamples,
} from "../services/sleepService";

export const registerHealthRoutes = (api: Hono<{ Bindings: Env }>) => {
  api.get("/health", (c) => c.json({ status: "ok" }));

  api.post("/health/heart-rate", async (c) => {
    const payload = await c.req.json().catch(() => null);
    const parsed = HeartRateUploadSchema.safeParse(payload);
    if (!parsed.success) {
      return c.json({ error: "invalid_payload" }, 400);
    }
    const db = getDb(c.env);
    const inserted = await insertHeartRateSamples(db, parsed.data.samples);

    const deletedIds = parsed.data.deleted_samples.map((item) => item.sample_id);
    const deleted = await deleteHeartRateSamples(db, deletedIds);

    return c.json({ inserted, deleted });
  });

  api.post("/health/sleep", async (c) => {
    const payload = await c.req.json().catch(() => null);
    const parsed = SleepUploadSchema.safeParse(payload);
    if (!parsed.success) {
      return c.json({ error: "invalid_payload" }, 400);
    }
    const db = getDb(c.env);
    const inserted = await insertSleepSamples(db, parsed.data.samples);

    const deletedIds = parsed.data.deleted_samples.map((item) => item.sample_id);
    const deleted = await deleteSleepSamples(db, deletedIds);

    return c.json({ inserted, deleted });
  });
};
