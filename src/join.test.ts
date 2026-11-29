import { expect, test } from "bun:test";
import { validateJoinSubmission } from "./join";

const completeSubmission = {
  fullName: "  Иван Петров  ",
  contact: "  +7 900 000-00-00  ",
  district: "  Заельцовский  ",
  birthDate: "1990-05-17",
  meetingCount: "один раз",
  vehicle: "  Lada Niva Travel  ",
  wantsMaxGroup: true,
  consent: true,
};

test("accepts and normalizes a complete membership submission", () => {
  const result = validateJoinSubmission(
    completeSubmission,
    new Date("2026-11-29T08:00:00.000Z"),
    () => "submission-123",
  );

  expect(result).toEqual({
    ok: true,
    value: {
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
    },
  });
});

test("rejects missing consent and required fields", () => {
  const result = validateJoinSubmission({ consent: false });

  expect(result).toEqual({
    ok: false,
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

test("rejects non-object and oversized values", () => {
  expect(validateJoinSubmission(null)).toEqual({
    ok: false,
    errors: { form: "invalid" },
  });

  const oversized = "x".repeat(121);
  const result = validateJoinSubmission({ ...completeSubmission, fullName: oversized });
  expect(result).toEqual({ ok: false, errors: { fullName: "too_long" } });
  expect(JSON.stringify(result)).not.toContain(oversized);
});

test("rejects invalid date and meeting count", () => {
  const result = validateJoinSubmission({
    ...completeSubmission,
    birthDate: "2024-02-31",
    meetingCount: "много",
  });

  expect(result).toEqual({
    ok: false,
    errors: { birthDate: "invalid", meetingCount: "invalid" },
  });
});

test("generates a stable row identifier and timestamp", () => {
  let idCalls = 0;
  const result = validateJoinSubmission(
    completeSubmission,
    new Date("2026-01-02T03:04:05.000Z"),
    () => {
      idCalls += 1;
      return "uuid-456";
    },
  );

  expect(result.ok && result.value.submissionId).toBe("uuid-456");
  expect(result.ok && result.value.submittedAt).toBe("2026-01-02T03:04:05.000Z");
  expect(idCalls).toBe(1);
});

test("keeps a valid client submission identifier across retries", () => {
  const submissionId = "123e4567-e89b-42d3-a456-426614174000";
  const first = validateJoinSubmission({ ...completeSubmission, submissionId });
  const retry = validateJoinSubmission({ ...completeSubmission, submissionId });

  expect(first.ok && first.value.submissionId).toBe(submissionId);
  expect(retry.ok && retry.value.submissionId).toBe(submissionId);
  expect(validateJoinSubmission({ ...completeSubmission, submissionId: "not-an-id" })).toEqual({
    ok: false,
    errors: { submissionId: "invalid" },
  });
});
