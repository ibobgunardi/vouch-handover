import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import app from "../src/app.ts";

app.use("*", serveStatic({ root: "./public" }));
serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 3130) }, (i) => console.log(`http://localhost:${i.port}`));
