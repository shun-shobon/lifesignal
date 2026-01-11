import { Hono } from "hono";
import { cors } from "hono/cors";

import { registerAdminRoutes } from "./routes/admin";
import { registerDashboardRoutes } from "./routes/dashboard";
import { registerHealthRoutes } from "./routes/health";
import type { Env } from "./types";

const api = new Hono<{ Bindings: Env }>().basePath("/api");

api.use("*", cors({ origin: "*" }));

registerHealthRoutes(api);
registerDashboardRoutes(api);
registerAdminRoutes(api);

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return api.fetch(request, env, ctx);
    }
    return env.ASSETS.fetch(request);
  },
};
