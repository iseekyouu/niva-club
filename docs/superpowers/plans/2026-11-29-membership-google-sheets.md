# Membership Google Sheets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the current nivansk.ru membership form to the React page and append each valid submission to a configured Google Sheet.

**Architecture:** The browser posts JSON to `POST /api/join`. A focused domain module validates and normalizes the submission, the API applies honeypot and in-memory rate limiting, and a Google Sheets gateway obtains a service-account token and appends one `RAW` row through the official REST API. Dependencies are injected at module boundaries so tests never contact Google or mutate a real spreadsheet.

**Tech Stack:** Bun 1.4.5, TypeScript 7, React 19, Google Sheets API v4, `google-auth-library`, Bun test.

**Spec:** `docs/superpowers/specs/2026-11-29-membership-google-sheets-design.md`

## Global Constraints

- Keep `HOST=127.0.0.1` and `PORT=3100` in the ignored local `.env`; do not expose or commit credentials.
- Store no local copy of submissions and do not log personal data.
- Append values with `valueInputOption=RAW` and `insertDataOption=INSERT_ROWS`.
- Reject incomplete Google configuration with a neutral client error that contains no key, sheet ID, or upstream response.
- Preserve `GET /api/health` and the current Bun HTML-import/HMR setup.
- Do not send email, publish, deploy, or modify any real Google Sheet during automated tests.

## Review Focus

- Non-object, oversized, or malformed JSON must return `400`, never crash the handler (Task 1 and Task 3 tests).
- Spreadsheet-formula prefixes in user text must remain inert because the request uses `RAW` (Task 2 request-shape test).
- Concurrent visitors must not share one accidental rate-limit bucket when a client IP is available (Task 3 limiter tests).
- Missing or escaped newlines in `GOOGLE_PRIVATE_KEY` must produce a safe configuration error (Task 2 config tests).
- A successful Google append followed by a lost browser response may be retried; the generated submission ID must make duplicates identifiable in the sheet (Task 1 ID test and Task 3 response-loss documentation test).

---

### Task 1: Membership submission validation

**Files:**
- Create: `src/join.ts`
- Create: `src/join.test.ts`

**Interfaces:**
- Produces: `JoinSubmission`, `ValidatedJoinSubmission`, `JoinValidationResult`, and `validateJoinSubmission(input: unknown, now?: Date, idFactory?: () => string): JoinValidationResult`.
- `ValidatedJoinSubmission` contains `submittedAt`, `submissionId`, `fullName`, `contact`, `district`, `birthDate`, `meetingCount`, `vehicle`, `wantsMaxGroup`, and `consent`.

- [ ] **Step 1: Write failing validation tests**

Add tests named `accepts and normalizes a complete membership submission`, `rejects missing consent and required fields`, `rejects non-object and oversized values`, `rejects invalid date and meeting count`, and `generates a stable row identifier and timestamp`. Assert normalized trimmed strings, explicit maximum lengths, ISO timestamp, injected UUID, and field-level error codes without echoing submitted values.

- [ ] **Step 2: Run validation tests and verify RED**

Run: `bun test src/join.test.ts`
Expected: FAIL because `src/join.ts` and its exports do not exist.

- [ ] **Step 3: Implement the validation types and function**

Implement `validateJoinSubmission(input, now, idFactory)` in `src/join.ts`. Require `fullName`, `contact`, `district`, `birthDate`, `meetingCount`, `vehicle`, and `consent === true`; accept `wantsMaxGroup` as boolean; trim strings; reject unknown shapes, invalid `YYYY-MM-DD`, invalid meeting-count enum, and values over their documented limits.

- [ ] **Step 4: Run validation tests and verify GREEN**

Run: `bun test src/join.test.ts`
Expected: all Task 1 tests pass with zero failures.

- [ ] **Step 5: Commit Task 1**

```bash
git add src/join.ts src/join.test.ts
git commit -m "feat: validate membership submissions"
```

### Task 2: Google Sheets gateway

**Files:**
- Modify: `package.json`
- Modify: `bun.lock`
- Create: `src/google-sheets.ts`
- Create: `src/google-sheets.test.ts`

**Interfaces:**
- Consumes: `ValidatedJoinSubmission` from Task 1.
- Produces: `SheetsConfig`, `readSheetsConfig(env: Record<string, string | undefined>): SheetsConfig`, `SheetsWriter`, and `createSheetsWriter(config: SheetsConfig, dependencies?: SheetsDependencies): SheetsWriter`.
- `SheetsWriter.append(submission: ValidatedJoinSubmission): Promise<void>` is the only API-facing write operation.
- `SheetsDependencies` permits injected `getAccessToken` and `fetch` implementations for tests.

- [ ] **Step 1: Add the failing configuration and request-shape tests**

Test that `readSheetsConfig` decodes escaped `\\n` in the private key, rejects each missing value without including it in the error, parses the sheet/range, and that `append` sends ten ordered values to the encoded `values/{range}:append` endpoint with `valueInputOption=RAW`, `insertDataOption=INSERT_ROWS`, and bearer authorization. Include a value starting with `=` and assert it remains unchanged in the JSON body.

- [ ] **Step 2: Run the gateway tests and verify RED**

Run: `bun test src/google-sheets.test.ts`
Expected: FAIL because the gateway module does not exist.

- [ ] **Step 3: Add the supported Google authentication dependency**

Run: `bun add google-auth-library`
Expected: `package.json` and `bun.lock` record the dependency without unrelated upgrades.

- [ ] **Step 4: Implement configuration and append behavior**

Implement `readSheetsConfig` and `createSheetsWriter`. Use `google-auth-library` only for the service-account access token with the `https://www.googleapis.com/auth/spreadsheets` scope; use injected/global `fetch` for the append request, a bounded timeout, and generic typed errors that do not carry response bodies or credentials.

- [ ] **Step 5: Run the gateway tests and verify GREEN**

Run: `bun test src/google-sheets.test.ts`
Expected: all Task 2 tests pass; no real network request occurs.

- [ ] **Step 6: Commit Task 2**

```bash
git add package.json bun.lock src/google-sheets.ts src/google-sheets.test.ts
git commit -m "feat: append membership requests to Google Sheets"
```

### Task 3: Membership API endpoint and abuse controls

**Files:**
- Modify: `src/api.ts`
- Modify: `src/api.test.ts`
- Modify: `src/index.ts`

**Interfaces:**
- Consumes: `validateJoinSubmission`, `readSheetsConfig`, and `SheetsWriter.append`.
- Produces: `createApiHandler(dependencies?: ApiDependencies): (request: Request, clientIp?: string) => Promise<Response>` and the production `handleApi`.
- Produces: `createRateLimiter(options): RateLimiter`, where `RateLimiter.consume(key: string, now?: number): boolean` permits at most three accepted attempts per 15 minutes per client key.

- [ ] **Step 1: Extend API tests with failing endpoint cases**

Add tests for successful `POST /api/join`, malformed JSON, invalid form data, filled honeypot, missing configuration, writer failure, non-POST method, three allowed attempts plus a blocked fourth attempt, and separate IP buckets. Assert only neutral JSON messages and status codes; assert the injected writer receives exactly one normalized submission on success.

- [ ] **Step 2: Run API tests and verify RED**

Run: `bun test src/api.test.ts`
Expected: existing health tests pass and new join tests fail because the endpoint is absent.

- [ ] **Step 3: Implement the asynchronous API handler and limiter**

Implement the declared interfaces in `src/api.ts`, preserving health/404/405 behavior. Parse bounded JSON, reject a non-empty `website` honeypot as a neutral accepted response without calling the writer, and never include thrown error text in the response.

- [ ] **Step 4: Pass a trustworthy connection key from Bun server**

Update `src/index.ts` routing so the join handler receives `server.requestIP(request)?.address` for rate limiting while HTML imports, HMR, health routing, host, and port behavior remain intact.

- [ ] **Step 5: Run API tests and verify GREEN**

Run: `bun test src/api.test.ts`
Expected: health and membership endpoint tests all pass with zero failures.

- [ ] **Step 6: Commit Task 3**

```bash
git add src/api.ts src/api.test.ts src/index.ts
git commit -m "feat: accept protected membership requests"
```

### Task 4: React membership form

**Files:**
- Create: `src/JoinForm.tsx`
- Create: `src/JoinForm.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/index.css`

**Interfaces:**
- Consumes: `POST /api/join` JSON contract from Task 3.
- Produces: `JoinForm({ submit? }: JoinFormProps)` with an injectable submit function for tests and accessible status feedback.

- [ ] **Step 1: Write failing form-render and state tests**

Test that static rendering contains every field from the existing site, the consent checkbox, hidden `website` honeypot, and submit button. Test the extracted default submit function against a fake `fetch` for success and neutral failure responses, including double-submit prevention state exposed through the component contract.

- [ ] **Step 2: Run form tests and verify RED**

Run: `bun test src/JoinForm.test.tsx`
Expected: FAIL because `JoinForm.tsx` does not exist.

- [ ] **Step 3: Implement the form and integrate it into the page**

Create controlled form state, accessible labels, native constraints matching server limits, consent text, loading/success/error feedback, reset after success, and no display of internal error details. Add the form after the intro content in `App.tsx` and extend the existing visual language in `index.css` with responsive mobile layout and visible focus styles.

- [ ] **Step 4: Run form tests and verify GREEN**

Run: `bun test src/JoinForm.test.tsx`
Expected: all Task 4 tests pass with zero failures.

- [ ] **Step 5: Commit Task 4**

```bash
git add src/JoinForm.tsx src/JoinForm.test.tsx src/App.tsx src/index.css
git commit -m "feat: add membership application form"
```

### Task 5: Configuration documentation and end-to-end verification

**Files:**
- Modify: `.env.example`
- Modify: `README.md`
- Create: `src/config.test.ts`

**Interfaces:**
- Consumes: configuration names and setup steps from Tasks 2–4.
- Produces: a secret-free setup guide and a verified local application.

- [ ] **Step 1: Add configuration contract checks**

Create `src/config.test.ts` to read `.env.example` and assert it contains `GOOGLE_SHEET_ID`, `GOOGLE_SHEET_RANGE`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, and an empty `GOOGLE_PRIVATE_KEY`, with no private-key body or real sheet ID.

- [ ] **Step 2: Run the configuration check and verify RED**

Run: `bun test`
Expected: the new configuration assertion fails because `.env.example` lacks Google settings.

- [ ] **Step 3: Document Google setup and safe local configuration**

Update `.env.example` with placeholders while retaining `HOST` and `PORT`. Update `README.md` with service-account creation, Sheets API enablement, sharing the sheet with the service-account email, the exact ten column headers, copying placeholders into the ignored `.env`, and the fact that the app returns an unavailable message until configured.

- [ ] **Step 4: Run the complete automated verification**

Run: `bun test && bun run typecheck && bun run build`
Expected: all tests pass, typecheck reports no errors, and the browser build succeeds.

- [ ] **Step 5: Verify the live Orca app without real Google credentials**

Reload `http://127.0.0.1:3100/`, verify the form and all fields render, confirm `GET /api/health` returns `{"status":"ok"}`, and submit a valid form against the intentionally unconfigured environment to verify a safe user-facing unavailable state without any credential or personal-data log output.

- [ ] **Step 6: Commit Task 5**

```bash
git add .env.example README.md src/config.test.ts
git commit -m "docs: configure Google Sheets membership storage"
```
