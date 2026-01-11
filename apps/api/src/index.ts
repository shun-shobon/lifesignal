import { Hono } from "hono";

const app = new Hono()
  .get("/", (c) => c.text("Hello World"))
  .post("/v1/health/*", async (c) => {
    console.log(JSON.stringify(await c.req.json(), null, 2));

    return c.text("OK");
  });

export default app;
