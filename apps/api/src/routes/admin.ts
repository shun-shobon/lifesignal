import { Hono } from "hono";
import { lt } from "drizzle-orm";
import { PruneRequestSchema, PruneResponseSchema } from "@lifesignal/schema";

import type { Env } from "../types";
import { heartRateSamples, sleepSamples } from "../db/schema";
import { getDb } from "../services/db";
import { getChanges } from "../utils/batching";
import { DAY_MS } from "../utils/timeZone";

export const registerAdminRoutes = (api: Hono<{ Bindings: Env }>) => {
  api.post("/admin/prune", async (c) => {
    const payload = await c.req.json().catch(() => null);
    const parsed = PruneRequestSchema.safeParse(payload);
    if (!parsed.success) {
      return c.json({ error: "invalid_payload" }, 400);
    }
    const cutoff = new Date(Date.now() - parsed.data.older_than_days * DAY_MS);
    const cutoffIso = cutoff.toISOString();
    const db = getDb(c.env);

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
};
