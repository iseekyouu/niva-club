import { serve } from "bun";
import index from "./index.html";
import { handleApi } from "./api";

/**
 * On Fly.io every request arrives from Fly's edge proxy, which sets Fly-Client-IP
 * to the real visitor address (and overwrites any value the client sent).
 * Elsewhere we use the socket address, ignoring forwarded headers that clients can spoof.
 */
function clientIp(request: Request, socketIp: string | undefined): string | undefined {
  if (process.env.FLY_APP_NAME) return request.headers.get("Fly-Client-IP") ?? socketIp;
  return socketIp;
}

const server = serve({
  hostname: process.env.HOST ?? "127.0.0.1",
  port: Number(process.env.PORT ?? 3000),
  routes: {
    "/api": (request, server) => handleApi(request, clientIp(request, server.requestIP(request)?.address)),
    "/api/*": (request, server) => handleApi(request, clientIp(request, server.requestIP(request)?.address)),
    "/*": index,
  },
  development: process.env.NODE_ENV !== "production" && {
    hmr: true,
    console: true,
  },
});

console.log(`Niva Club: ${server.url}`);
