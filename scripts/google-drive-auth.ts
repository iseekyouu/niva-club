/**
 * One-time setup for photo albums on the club Google Drive.
 *
 *   bun scripts/google-drive-auth.ts path/to/client_secret.json
 *
 * Opens Google sign-in for a "Desktop app" OAuth client, receives a refresh token
 * on a local loopback port, creates the root albums folder (unless one is already
 * configured) and writes the GOOGLE_OAUTH_* / GOOGLE_DRIVE_* values into .env.
 */
import { OAuth2Client, CodeChallengeMethod } from "google-auth-library";
import { randomBytes } from "node:crypto";

const SCOPE = "https://www.googleapis.com/auth/drive.file";
const ROOT_FOLDER_NAME = "Нива Клуб — фотоальбомы";
const ENV_PATH = ".env";

const clientPath = process.argv[2];
if (!clientPath) {
  console.error("Usage: bun scripts/google-drive-auth.ts path/to/client_secret.json");
  process.exit(1);
}

const clientFile = JSON.parse(await Bun.file(clientPath).text()) as {
  installed?: { client_id: string; client_secret: string };
};
if (!clientFile.installed) {
  console.error("Нужен OAuth-клиент типа «Приложение для ПК» (Desktop app).");
  process.exit(1);
}
const { client_id: clientId, client_secret: clientSecret } = clientFile.installed;

const state = randomBytes(16).toString("hex");
let resolveCode: (code: string) => void;
let rejectCode: (error: Error) => void;
const codePromise = new Promise<string>((resolve, reject) => {
  resolveCode = resolve;
  rejectCode = reject;
});

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== "/callback") return new Response("Not found", { status: 404 });
    const error = url.searchParams.get("error");
    const code = url.searchParams.get("code");
    if (url.searchParams.get("state") !== state) {
      rejectCode(new Error("state mismatch"));
    } else if (error || !code) {
      rejectCode(new Error(error ?? "no code"));
    } else {
      resolveCode(code);
    }
    return new Response(
      "<meta charset=utf-8><p style='font:18px system-ui;padding:40px'>Готово, можно закрыть вкладку и вернуться в терминал.</p>",
      { headers: { "Content-Type": "text/html; charset=utf-8" } },
    );
  },
});

const redirectUri = `http://127.0.0.1:${server.port}/callback`;
const client = new OAuth2Client({ clientId, clientSecret, redirectUri });
const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync();
const authUrl = client.generateAuthUrl({
  access_type: "offline",
  prompt: "consent",
  scope: [SCOPE],
  state,
  code_challenge: codeChallenge,
  code_challenge_method: CodeChallengeMethod.S256,
});

console.log("\nОткройте ссылку и войдите в клубный аккаунт Google:\n");
console.log(authUrl, "\n");
Bun.spawn(["open", authUrl], { stdout: "ignore", stderr: "ignore" });

let code: string;
try {
  code = await codePromise;
} finally {
  server.stop();
}

const { tokens } = await client.getToken({ code, codeVerifier, redirect_uri: redirectUri });
if (!tokens.refresh_token) {
  console.error("Google не выдал refresh token. Отзовите доступ на myaccount.google.com/permissions и повторите.");
  process.exit(1);
}
client.setCredentials(tokens);

const envText = (await Bun.file(ENV_PATH).exists()) ? await Bun.file(ENV_PATH).text() : "";
const existingFolder = envText.match(/^GOOGLE_DRIVE_ALBUMS_FOLDER_ID=(.+)$/m)?.[1]?.trim();

let folderId = existingFolder;
if (!folderId) {
  const { token } = await client.getAccessToken();
  const response = await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ name: ROOT_FOLDER_NAME, mimeType: "application/vnd.google-apps.folder" }),
  });
  if (!response.ok) {
    console.error("Не удалось создать папку на Диске:", response.status, await response.text());
    process.exit(1);
  }
  folderId = ((await response.json()) as { id: string }).id;
  console.log(`Создана папка «${ROOT_FOLDER_NAME}» на Диске.`);
}

const values: Record<string, string> = {
  GOOGLE_OAUTH_CLIENT_ID: clientId,
  GOOGLE_OAUTH_CLIENT_SECRET: clientSecret,
  GOOGLE_OAUTH_REFRESH_TOKEN: tokens.refresh_token,
  GOOGLE_DRIVE_ALBUMS_FOLDER_ID: folderId,
};

let nextEnv = envText;
for (const [key, value] of Object.entries(values)) {
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^${key}=.*$`, "m");
  nextEnv = pattern.test(nextEnv)
    ? nextEnv.replace(pattern, line)
    : `${nextEnv}${nextEnv && !nextEnv.endsWith("\n") ? "\n" : ""}${line}\n`;
}
await Bun.write(ENV_PATH, nextEnv);
const { chmod } = await import("node:fs/promises");
await chmod(ENV_PATH, 0o600);

console.log("Готово: ключи доступа к Диску записаны в .env.");
