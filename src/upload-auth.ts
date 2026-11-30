import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "upload_session";
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;

export interface UploadAuthConfig {
  /** Shared password for the upload page; uploads are disabled when it is empty. */
  password: string;
  /** Adds the Secure flag to the cookie (production over HTTPS). */
  secureCookie: boolean;
}

export function readUploadAuthConfig(env: Record<string, string | undefined>): UploadAuthConfig {
  return {
    password: env.UPLOAD_PASSWORD?.trim() ?? "",
    secureCookie: env.NODE_ENV === "production",
  };
}

function sign(password: string, payload: string): string {
  // The key is derived from the password, so changing UPLOAD_PASSWORD logs everyone out.
  return createHmac("sha256", `upload-session:${password}`).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function checkPassword(config: UploadAuthConfig, candidate: unknown): boolean {
  if (!config.password || typeof candidate !== "string") return false;
  // Compare HMACs so the comparison is constant-time regardless of input length.
  return safeEqual(sign(config.password, candidate), sign(config.password, config.password));
}

export function createSessionCookie(config: UploadAuthConfig, nowMs = Date.now()): string {
  const expires = Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS;
  const value = `${expires}.${sign(config.password, String(expires))}`;
  return [
    `${SESSION_COOKIE}=${value}`,
    "Path=/api",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${SESSION_TTL_SECONDS}`,
    ...(config.secureCookie ? ["Secure"] : []),
  ].join("; ");
}

export function clearSessionCookie(config: UploadAuthConfig): string {
  return [
    `${SESSION_COOKIE}=`,
    "Path=/api",
    "HttpOnly",
    "SameSite=Strict",
    "Max-Age=0",
    ...(config.secureCookie ? ["Secure"] : []),
  ].join("; ");
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("Cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

export function isAuthenticated(config: UploadAuthConfig, request: Request, nowMs = Date.now()): boolean {
  if (!config.password) return false;
  const value = readCookie(request, SESSION_COOKIE);
  if (!value) return false;
  const [expires, signature] = value.split(".");
  if (!expires || !signature || !/^\d+$/.test(expires)) return false;
  if (Number(expires) * 1000 <= nowMs) return false;
  return safeEqual(signature, sign(config.password, expires));
}
