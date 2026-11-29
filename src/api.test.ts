import { expect, test } from "bun:test";
import { createApiHandler, createRateLimiter, handleApi } from "./api";
import type { ValidatedJoinSubmission } from "./join";

const validBody = {
  fullName: " Иван Петров ",
  contact: "+7 900 000-00-00",
  district: "Заельцовский",
  birthDate: "1990-05-17",
  meetingCount: "один раз",
  vehicle: "Lada Niva Travel",
  wantsMaxGroup: true,
  consent: true,
  website: "",
};

function joinRequest(body: unknown, method = "POST") {
  return new Request("http://localhost/api/join", {
    method,
    headers: { "Content-Type": "application/json" },
    body: method === "POST" ? JSON.stringify(body) : undefined,
  });
}

test("health endpoint confirms the API is available", async () => {
  const response = await handleApi(new Request("http://localhost/api/health"));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ status: "ok" });
});

test("unknown API endpoints return JSON with status 404", async () => {
  const response = await handleApi(new Request("http://localhost/api/missing"));
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Not found" });
});

test("health endpoint rejects methods other than GET", async () => {
  const response = await handleApi(new Request("http://localhost/api/health", { method: "POST" }));
  expect(response.status).toBe(405);
  expect(response.headers.get("Allow")).toBe("GET");
});

test("POST /api/join validates and stores one normalized submission", async () => {
  const stored: ValidatedJoinSubmission[] = [];
  const handler = createApiHandler({
    writer: { append: async (submission) => { stored.push(submission); } },
    now: () => new Date("2026-11-29T08:00:00.000Z"),
    idFactory: () => "submission-123",
  });

  const response = await handler(joinRequest(validBody), "203.0.113.10");

  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({ ok: true, message: "Заявка отправлена" });
  expect(stored).toEqual([{
    submittedAt: "2026-11-29T08:00:00.000Z",
    submissionId: "submission-123",
    fullName: "Иван Петров",
    contact: "+7 900 000-00-00",
    district: "Заельцовский",
    birthDate: "1990-05-17",
    meetingCount: "один раз",
    vehicle: "Lada Niva Travel",
    wantsMaxGroup: true,
    consent: true,
  }]);
});

test("POST /api/join rejects malformed JSON and invalid form data", async () => {
  const handler = createApiHandler({ writer: { append: async () => {} } });
  const malformed = await handler(new Request("http://localhost/api/join", {
    method: "POST",
    body: "{not-json",
  }));
  expect(malformed.status).toBe(400);
  expect(await malformed.json()).toEqual({ ok: false, message: "Проверьте данные анкеты" });

  const invalid = await handler(joinRequest({ consent: false }));
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toEqual({
    ok: false,
    message: "Проверьте данные анкеты",
    errors: {
      fullName: "required",
      contact: "required",
      district: "required",
      birthDate: "required",
      meetingCount: "required",
      vehicle: "required",
      consent: "consent_required",
    },
  });
});

test("POST /api/join accepts a filled honeypot without writing", async () => {
  const stored: ValidatedJoinSubmission[] = [];
  const handler = createApiHandler({
    writer: { append: async (submission) => { stored.push(submission); } },
  });

  const response = await handler(joinRequest({ ...validBody, website: "spam.example" }));
  expect(response.status).toBe(202);
  expect(await response.json()).toEqual({ ok: true, message: "Заявка отправлена" });
  expect(stored).toEqual([]);
});

test("POST /api/join returns a neutral unavailable response for missing config or writer failure", async () => {
  const missingConfig = createApiHandler({ env: {} });
  const missingResponse = await missingConfig(joinRequest(validBody));
  expect(missingResponse.status).toBe(503);
  expect(await missingResponse.json()).toEqual({
    ok: false,
    message: "Сервис временно недоступен. Попробуйте позже.",
  });

  const failingWriter = createApiHandler({
    writer: { append: async () => { throw new Error("secret upstream response"); } },
  });
  const failureResponse = await failingWriter(joinRequest(validBody));
  expect(failureResponse.status).toBe(503);
  expect(JSON.stringify(await failureResponse.json())).not.toContain("secret upstream response");
});

test("/api/join rejects methods other than POST", async () => {
  const handler = createApiHandler({ writer: { append: async () => {} } });
  const response = await handler(joinRequest(undefined, "GET"));
  expect(response.status).toBe(405);
  expect(response.headers.get("Allow")).toBe("POST");
});

test("rate limiter allows three attempts and blocks the fourth for one client", () => {
  const limiter = createRateLimiter({ limit: 3, windowMs: 15 * 60_000 });
  expect(limiter.consume("203.0.113.10", 1_000)).toBe(true);
  expect(limiter.consume("203.0.113.10", 2_000)).toBe(true);
  expect(limiter.consume("203.0.113.10", 3_000)).toBe(true);
  expect(limiter.consume("203.0.113.10", 4_000)).toBe(false);
  expect(limiter.consume("203.0.113.10", 901_001)).toBe(true);
});

test("rate limiter keeps separate client IP buckets", () => {
  const limiter = createRateLimiter({ limit: 1, windowMs: 15 * 60_000 });
  expect(limiter.consume("203.0.113.10", 1_000)).toBe(true);
  expect(limiter.consume("203.0.113.10", 2_000)).toBe(false);
  expect(limiter.consume("203.0.113.11", 2_000)).toBe(true);
});

test("POST /api/join blocks the fourth accepted attempt for one client", async () => {
  const stored: ValidatedJoinSubmission[] = [];
  const handler = createApiHandler({
    writer: { append: async (submission) => { stored.push(submission); } },
    rateLimiter: createRateLimiter({ limit: 3, windowMs: 15 * 60_000 }),
  });

  for (let attempt = 0; attempt < 3; attempt += 1) {
    expect((await handler(joinRequest(validBody), "203.0.113.10")).status).toBe(201);
  }
  const blocked = await handler(joinRequest(validBody), "203.0.113.10");
  expect(blocked.status).toBe(429);
  expect(await blocked.json()).toEqual({
    ok: false,
    message: "Слишком много попыток. Попробуйте позже.",
  });
  expect(stored).toHaveLength(3);
});
