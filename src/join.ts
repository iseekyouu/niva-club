export const MEETING_COUNTS = ["ни разу", "один раз", "два раза и больше"] as const;

export type MeetingCount = (typeof MEETING_COUNTS)[number];

export interface JoinSubmission {
  submissionId?: string;
  fullName: string;
  contact: string;
  district: string;
  birthDate: string;
  meetingCount: MeetingCount;
  vehicle: string;
  wantsMaxGroup: boolean;
  consent: boolean;
}

export interface ValidatedJoinSubmission extends JoinSubmission {
  submittedAt: string;
  submissionId: string;
}

export type JoinValidationError = "required" | "too_long" | "invalid" | "consent_required";

export type JoinValidationResult =
  | { ok: true; value: ValidatedJoinSubmission }
  | { ok: false; errors: Record<string, JoinValidationError> };

const TEXT_LIMITS = {
  fullName: 120,
  contact: 120,
  district: 120,
  vehicle: 120,
} as const;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRealIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

export function validateJoinSubmission(
  input: unknown,
  now = new Date(),
  idFactory: () => string = () => crypto.randomUUID(),
): JoinValidationResult {
  if (!isRecord(input)) {
    return { ok: false, errors: { form: "invalid" } };
  }

  const errors: Record<string, JoinValidationError> = {};
  const normalized: Partial<JoinSubmission> = {};

  for (const field of Object.keys(TEXT_LIMITS) as Array<keyof typeof TEXT_LIMITS>) {
    const raw = input[field];
    if (typeof raw !== "string" || raw.trim() === "") {
      errors[field] = "required";
      continue;
    }

    const value = raw.trim();
    if (value.length > TEXT_LIMITS[field]) {
      errors[field] = "too_long";
      continue;
    }
    normalized[field] = value;
  }

  if (typeof input.birthDate !== "string" || input.birthDate.trim() === "") {
    errors.birthDate = "required";
  } else if (!isRealIsoDate(input.birthDate.trim())) {
    errors.birthDate = "invalid";
  } else {
    normalized.birthDate = input.birthDate.trim();
  }

  if (typeof input.meetingCount !== "string" || input.meetingCount.trim() === "") {
    errors.meetingCount = "required";
  } else if (!MEETING_COUNTS.includes(input.meetingCount.trim() as MeetingCount)) {
    errors.meetingCount = "invalid";
  } else {
    normalized.meetingCount = input.meetingCount.trim() as MeetingCount;
  }

  if (input.consent !== true) {
    errors.consent = "consent_required";
  } else {
    normalized.consent = true;
  }

  if (input.wantsMaxGroup !== undefined && typeof input.wantsMaxGroup !== "boolean") {
    errors.wantsMaxGroup = "invalid";
  } else {
    normalized.wantsMaxGroup = input.wantsMaxGroup === true;
  }

  if (input.submissionId !== undefined) {
    if (typeof input.submissionId !== "string" || !UUID_PATTERN.test(input.submissionId)) {
      errors.submissionId = "invalid";
    } else {
      normalized.submissionId = input.submissionId.toLowerCase();
    }
  }

  if (Object.keys(errors).length > 0) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    value: {
      submittedAt: now.toISOString(),
      submissionId: normalized.submissionId ?? idFactory(),
      fullName: normalized.fullName!,
      contact: normalized.contact!,
      district: normalized.district!,
      birthDate: normalized.birthDate!,
      meetingCount: normalized.meetingCount!,
      vehicle: normalized.vehicle!,
      wantsMaxGroup: normalized.wantsMaxGroup!,
      consent: true,
    },
  };
}
