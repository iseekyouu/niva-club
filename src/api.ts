import { createSheetsWriter, readSheetsConfig } from "./google-sheets";
import type { SheetsWriter } from "./google-sheets";
import { validateJoinSubmission } from "./join";

const MAX_JSON_BYTES = 16 * 1024;
const SUCCESS = { ok: true, message: "Заявка отправлена" } as const;
const INVALID = { ok: false, message: "Проверьте данные анкеты" } as const;
const UNAVAILABLE = { ok: false, message: "Сервис временно недоступен. Попробуйте позже." } as const;
const TOO_MANY = { ok: false, message: "Слишком много попыток. Попробуйте позже." } as const;

export interface RateLimiter {
  readonly size: number;
  consume(key: string, now?: number): boolean;
}

export interface RateLimiterOptions {
  limit: number;
  windowMs: number;
}

export interface ApiDependencies {
  writer?: SheetsWriter;
  env?: Record<string, string | undefined>;
  rateLimiter?: RateLimiter;
  now?: () => Date;
  idFactory?: () => string;
}

export function createRateLimiter({ limit, windowMs }: RateLimiterOptions): RateLimiter {
  const buckets = new Map<string, { startedAt: number; count: number }>();

  return {
    get size() { return buckets.size; },
    consume(key, now = Date.now()) {
      for (const [bucketKey, bucketValue] of buckets) {
        if (now - bucketValue.startedAt >= windowMs) buckets.delete(bucketKey);
      }
      const bucket = buckets.get(key);
      if (!bucket || now - bucket.startedAt >= windowMs) {
        buckets.set(key, { startedAt: now, count: 1 });
        return true;
      }
      if (bucket.count >= limit) return false;
      bucket.count += 1;
      return true;
    },
  };
}

async function readBoundedJson(request: Request): Promise<unknown> {
  const declaredLength = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_JSON_BYTES) {
    throw new Error("invalid body");
  }

  if (!request.body) throw new Error("invalid body");
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let body = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_JSON_BYTES) {
      await reader.cancel();
      throw new Error("invalid body");
    }
    body += decoder.decode(value, { stream: true });
  }
  body += decoder.decode();
  return JSON.parse(body);
}

function methodNotAllowed(allow: string): Response {
  return Response.json({ error: "Method not allowed" }, {
    status: 405,
    headers: { Allow: allow },
  });
}

export function createApiHandler(dependencies: ApiDependencies = {}) {
  const limiter = dependencies.rateLimiter ?? createRateLimiter({
    limit: 3,
    windowMs: 15 * 60_000,
  });

  return async function apiHandler(request: Request, clientIp?: string): Promise<Response> {
    const pathname = new URL(request.url).pathname;

    if (pathname === "/api/health") {
      if (request.method !== "GET") return methodNotAllowed("GET");
      return Response.json({ status: "ok" });
    }

    if (pathname !== "/api/join") {
      return Response.json({ error: "Not found" }, { status: 404 });
    }
    if (request.method !== "POST") return methodNotAllowed("POST");

    let input: unknown;
    try {
      input = await readBoundedJson(request);
    } catch {
      return Response.json(INVALID, { status: 400 });
    }

    const website = typeof input === "object" && input !== null && !Array.isArray(input)
      ? (input as Record<string, unknown>).website
      : undefined;
    if (typeof website === "string" && website.trim() !== "") {
      return Response.json(SUCCESS, { status: 202 });
    }

    const validation = validateJoinSubmission(
      input,
      dependencies.now?.() ?? new Date(),
      dependencies.idFactory,
    );
    if (!validation.ok) {
      return Response.json({ ...INVALID, errors: validation.errors }, { status: 400 });
    }

    if (!limiter.consume(clientIp ?? "unknown")) {
      return Response.json(TOO_MANY, { status: 429 });
    }

    try {
      const writer = dependencies.writer
        ?? createSheetsWriter(readSheetsConfig(dependencies.env ?? process.env));
      await writer.append(validation.value);
      return Response.json(SUCCESS, { status: 201 });
    } catch {
      return Response.json(UNAVAILABLE, { status: 503 });
    }
  };
}

export const handleApi = createApiHandler();
