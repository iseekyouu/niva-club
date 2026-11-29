import { serve } from "bun";
import index from "./index.html";
import { handleApi } from "./api";

const server = serve({
  hostname: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 3000),
  routes: {
    "/api": handleApi,
    "/api/*": handleApi,
    "/*": index,
  },
  development: process.env.NODE_ENV !== "production" && {
    hmr: true,
    console: true,
  },
});

console.log(`Niva Club: ${server.url}`);
