import { expect, test } from "bun:test";
import { createSheetsWriter, readSheetsConfig } from "./google-sheets";
import type { ValidatedJoinSubmission } from "./join";

const env = {
  GOOGLE_SHEET_ID: "sheet-id-123",
  GOOGLE_SHEET_RANGE: "Заявки!A:J",
  GOOGLE_SERVICE_ACCOUNT_EMAIL: "niva-club@example.iam.gserviceaccount.com",
  GOOGLE_PRIVATE_KEY: "-----BEGIN PRIVATE KEY-----\\nsecret-key\\n-----END PRIVATE KEY-----\\n",
};

test("reads Google Sheets configuration and decodes escaped key newlines", () => {
  expect(readSheetsConfig(env)).toEqual({
    sheetId: "sheet-id-123",
    range: "Заявки!A:J",
    serviceAccountEmail: "niva-club@example.iam.gserviceaccount.com",
    privateKey: "-----BEGIN PRIVATE KEY-----\nsecret-key\n-----END PRIVATE KEY-----\n",
  });
});

test("rejects every missing Google Sheets setting with a safe error", () => {
  for (const key of Object.keys(env)) {
    const incomplete = { ...env, [key]: undefined };
    expect(() => readSheetsConfig(incomplete)).toThrow("Google Sheets configuration is incomplete");
    try {
      readSheetsConfig(incomplete);
    } catch (error) {
      expect(String(error)).not.toContain("sheet-id-123");
      expect(String(error)).not.toContain("secret-key");
    }
  }
});

test("rejects a malformed private key with a safe error", () => {
  expect(() => readSheetsConfig({ ...env, GOOGLE_PRIVATE_KEY: "not-a-private-key" }))
    .toThrow("Google Sheets configuration is incomplete");
});

test("appends ten ordered RAW values without interpreting formula prefixes", async () => {
  let requestedUrl = "";
  let requestedInit: RequestInit | undefined;
  const config = readSheetsConfig(env);
  const writer = createSheetsWriter(config, {
    getAccessToken: async () => "access-token",
    fetch: async (input, init) => {
      requestedUrl = String(input);
      requestedInit = init;
      return new Response(JSON.stringify({ updates: { updatedRows: 1 } }), { status: 200 });
    },
  });
  const submission: ValidatedJoinSubmission = {
    submittedAt: "2026-11-29T08:00:00.000Z",
    submissionId: "submission-123",
    fullName: "=IMPORTXML(\"https://example.com\")",
    contact: "+7 900 000-00-00",
    district: "Заельцовский",
    birthDate: "1990-05-17",
    meetingCount: "один раз",
    vehicle: "Lada Niva Travel",
    wantsMaxGroup: true,
    consent: true,
  };

  await writer.append(submission);

  expect(requestedUrl).toBe(
    "https://sheets.googleapis.com/v4/spreadsheets/sheet-id-123/values/%D0%97%D0%B0%D1%8F%D0%B2%D0%BA%D0%B8!A%3AJ:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS",
  );
  expect(requestedInit?.method).toBe("POST");
  expect(new Headers(requestedInit?.headers).get("Authorization")).toBe("Bearer access-token");
  expect(JSON.parse(String(requestedInit?.body))).toEqual({
    values: [[
      "2026-11-29T08:00:00.000Z",
      "submission-123",
      "=IMPORTXML(\"https://example.com\")",
      "+7 900 000-00-00",
      "Заельцовский",
      "1990-05-17",
      "один раз",
      "Lada Niva Travel",
      "да",
      "новая",
    ]],
  });
});

test("returns a generic error when Google rejects the append", async () => {
  const writer = createSheetsWriter(readSheetsConfig(env), {
    getAccessToken: async () => "access-token",
    fetch: async () => new Response("sensitive upstream details", { status: 403 }),
  });
  const submission: ValidatedJoinSubmission = {
    submittedAt: "2026-11-29T08:00:00.000Z",
    submissionId: "submission-123",
    fullName: "Иван Петров",
    contact: "+7 900 000-00-00",
    district: "Заельцовский",
    birthDate: "1990-05-17",
    meetingCount: "ни разу",
    vehicle: "Lada Niva",
    wantsMaxGroup: false,
    consent: true,
  };

  await expect(writer.append(submission)).rejects.toThrow("Unable to save membership request");
});

test("times out and aborts stalled access-token acquisition", async () => {
  let aborted = false;
  const writer = createSheetsWriter(readSheetsConfig(env), {
    timeoutMs: 5,
    getAccessToken: (signal) => new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => {
        aborted = true;
        reject(signal.reason);
      }, { once: true });
    }),
  });
  const submission: ValidatedJoinSubmission = {
    submittedAt: "2026-11-29T08:00:00.000Z",
    submissionId: "submission-123",
    fullName: "Иван Петров",
    contact: "+7 900 000-00-00",
    district: "Заельцовский",
    birthDate: "1990-05-17",
    meetingCount: "ни разу",
    vehicle: "Lada Niva",
    wantsMaxGroup: false,
    consent: true,
  };

  await expect(writer.append(submission)).rejects.toThrow("Unable to save membership request");
  expect(aborted).toBe(true);
});
