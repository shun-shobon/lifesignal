import { Hono } from "hono";
import type { Context } from "hono";
import { HeartRateUploadSchema, SleepUploadSchema } from "@lifesignal/schema";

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

const ensureBearerToken = (c: Context<{ Bindings: Env }>) => {
  const expected = c.env.API_TOKEN?.trim();
  if (!expected) {
    return c.json({ error: "auth_not_configured" }, 500);
  }
  const auth = c.req.header("Authorization") ?? "";
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match || match[1] !== expected) {
    return c.json({ error: "unauthorized" }, 401);
  }
  return null;
};

export const registerHealthRoutes = (api: Hono<{ Bindings: Env }>) => {
  api.get("/health", (c) => c.json({ status: "ok" }));

  api.post("/health/heart-rate", async (c) => {
    const authError = ensureBearerToken(c);
    if (authError) {
      return authError;
    }
    const payload = await c.req.json().catch(() => null);
    const parsed = HeartRateUploadSchema.safeParse(payload);
    if (!parsed.success) {
      return c.json({ error: "invalid_payload" }, 400);
    }
    const db = getDb(c.env);
    const inserted = await insertHeartRateSamples(db, parsed.data.samples);

    const deletedIds = parsed.data.deleted_samples.map(
      (item) => item.sample_id,
    );
    const deleted = await deleteHeartRateSamples(db, deletedIds);

    return c.json({ inserted, deleted });
  });

  api.post("/health/sleep", async (c) => {
    const authError = ensureBearerToken(c);
    if (authError) {
      return authError;
    }
    const payload = await c.req.json().catch(() => null);
    const parsed = SleepUploadSchema.safeParse(payload);
    if (!parsed.success) {
      return c.json({ error: "invalid_payload" }, 400);
    }
    const db = getDb(c.env);
    const inserted = await insertSleepSamples(db, parsed.data.samples);

    const deletedIds = parsed.data.deleted_samples.map(
      (item) => item.sample_id,
    );
    const deleted = await deleteSleepSamples(db, deletedIds);

    return c.json({ inserted, deleted });
  });
};
