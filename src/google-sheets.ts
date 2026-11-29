import { JWT } from "google-auth-library";
import type { ValidatedJoinSubmission } from "./join";

const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const APPEND_TIMEOUT_MS = 10_000;

export interface SheetsConfig {
  sheetId: string;
  range: string;
  serviceAccountEmail: string;
  privateKey: string;
}

export interface SheetsWriter {
  append(submission: ValidatedJoinSubmission): Promise<void>;
}

export type SheetsFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface SheetsDependencies {
  getAccessToken?: (signal: AbortSignal) => Promise<string>;
  fetch?: SheetsFetch;
  timeoutMs?: number;
}

export class SheetsConfigurationError extends Error {
  constructor() {
    super("Google Sheets configuration is incomplete");
    this.name = "SheetsConfigurationError";
  }
}

export class SheetsWriteError extends Error {
  constructor() {
    super("Unable to save membership request");
    this.name = "SheetsWriteError";
  }
}

function required(value: string | undefined): string {
  const normalized = value?.trim();
  if (!normalized) throw new SheetsConfigurationError();
  return normalized;
}

export function readSheetsConfig(env: Record<string, string | undefined>): SheetsConfig {
  const privateKey = required(env.GOOGLE_PRIVATE_KEY).replace(/\\n/g, "\n");
  if (
    !privateKey.startsWith("-----BEGIN PRIVATE KEY-----\n")
    || !privateKey.includes("\n-----END PRIVATE KEY-----")
  ) {
    throw new SheetsConfigurationError();
  }

  return {
    sheetId: required(env.GOOGLE_SHEET_ID),
    range: required(env.GOOGLE_SHEET_RANGE),
    serviceAccountEmail: required(env.GOOGLE_SERVICE_ACCOUNT_EMAIL),
    privateKey,
  };
}

async function createAccessToken(config: SheetsConfig): Promise<string> {
  const client = new JWT({
    email: config.serviceAccountEmail,
    key: config.privateKey,
    scopes: [SHEETS_SCOPE],
  });
  const result = await client.getAccessToken();
  if (!result.token) throw new SheetsWriteError();
  return result.token;
}

export function createSheetsWriter(
  config: SheetsConfig,
  dependencies: SheetsDependencies = {},
): SheetsWriter {
  const fetchImpl = dependencies.fetch ?? globalThis.fetch;
  const getAccessToken = dependencies.getAccessToken ?? (() => createAccessToken(config));
  const timeoutMs = dependencies.timeoutMs ?? APPEND_TIMEOUT_MS;

  return {
    async append(submission) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(new DOMException("Timed out", "TimeoutError")), timeoutMs);
      const aborted = new Promise<never>((_resolve, reject) => {
        controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true });
      });

      try {
        const token = await Promise.race([getAccessToken(controller.signal), aborted]);
        const url = new URL(
          `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(config.sheetId)}/values/${encodeURIComponent(config.range)}:append`,
        );
        url.searchParams.set("valueInputOption", "RAW");
        url.searchParams.set("insertDataOption", "INSERT_ROWS");

        const response = await fetchImpl(url, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            values: [[
              submission.submittedAt,
              submission.submissionId,
              submission.fullName,
              submission.contact,
              submission.district,
              submission.birthDate,
              submission.meetingCount,
              submission.vehicle,
              submission.wantsMaxGroup ? "да" : "нет",
              "новая",
            ]],
          }),
          signal: controller.signal,
        });

        if (!response.ok) throw new SheetsWriteError();
      } catch (error) {
        if (error instanceof SheetsWriteError) throw error;
        throw new SheetsWriteError();
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}
