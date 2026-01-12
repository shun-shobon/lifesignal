import { Hono } from "hono";
import { cors } from "hono/cors";

import { registerDashboardRoutes } from "./routes/dashboard";
import { registerHealthRoutes } from "./routes/health";
import { pruneOldData } from "./services/pruneService";
import type { Env } from "./types";

const api = new Hono<{ Bindings: Env }>().basePath("/api");

api.use("*", cors({ origin: "*" }));

registerHealthRoutes(api);
registerDashboardRoutes(api);

const DEFAULT_RETENTION_DAYS = 30;
const MAX_RETENTION_DAYS = 36500;

const resolveRetentionDays = (value: string | undefined) => {
  const parsed = Number.parseInt(value ?? "", 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_RETENTION_DAYS;
  }
  return Math.min(parsed, MAX_RETENTION_DAYS);
};

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return api.fetch(request, env, ctx);
    }
    return env.ASSETS.fetch(request);
  },
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    const retentionDays = resolveRetentionDays(env.PRUNE_RETENTION_DAYS);
    ctx.waitUntil(
      (async () => {
        try {
          const result = await pruneOldData(env, retentionDays);
          console.log(
            JSON.stringify({
              message: "scheduled_prune_completed",
              retentionDays,
              cutoff: result.cutoff,
              deleted: result.deleted,
            }),
          );
        } catch (error) {
          console.error(
            JSON.stringify({
              message: "scheduled_prune_failed",
              retentionDays,
              error: error instanceof Error ? error.message : String(error),
            }),
          );
        }
      })(),
    );
  },
};
