import {
  createDriveGallery,
  normalizeAlbumTitle,
  readDriveConfig,
  sniffImageType,
  type Gallery,
  type PhotoUpload,
} from "./drive";
import { createRateLimiter, type RateLimiter } from "./rate-limit";
import {
  checkPassword,
  clearSessionCookie,
  createSessionCookie,
  isAuthenticated,
  readUploadAuthConfig,
  type UploadAuthConfig,
} from "./upload-auth";

export const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
export const MAX_THUMB_BYTES = 2 * 1024 * 1024;
const MAX_UPLOAD_REQUEST_BYTES = MAX_PHOTO_BYTES + MAX_THUMB_BYTES + 64 * 1024;
const MAX_JSON_BYTES = 4 * 1024;

const UNAVAILABLE = { ok: false, message: "Фотоальбомы временно недоступны. Попробуйте позже." } as const;
const NOT_FOUND = { ok: false, message: "Альбом не найден" } as const;

export interface GalleryApiDependencies {
  gallery?: Gallery;
  env?: Record<string, string | undefined>;
  loginLimiter?: RateLimiter;
}

const UNAUTHORIZED = { ok: false, message: "Нужно войти, чтобы загружать фото" } as const;

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function methodNotAllowed(allow: string): Response {
  return Response.json({ error: "Method not allowed" }, { status: 405, headers: { Allow: allow } });
}

function safeFileName(name: string): string {
  const cleaned = name.replace(/[\u0000-\u001f/\\]/g, "_").trim().slice(0, 120);
  return cleaned || "photo.jpg";
}

/** Reads the body but stops as soon as it exceeds the limit, whatever Content-Length claims. */
async function readBoundedBody(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = Number(request.headers.get("Content-Length"));
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

async function readUpload(entry: FormDataEntryValue | null, maxBytes: number): Promise<PhotoUpload | "invalid" | null> {
  if (entry === null) return null;
  if (typeof entry === "string") return "invalid";
  if (entry.size === 0 || entry.size > maxBytes) return "invalid";
  const data = new Uint8Array(await entry.arrayBuffer());
  const type = sniffImageType(data);
  if (!type) return "invalid";
  return { name: safeFileName(entry.name), type, data };
}

export function createGalleryApiHandler(dependencies: GalleryApiDependencies = {}) {
  let gallery = dependencies.gallery;
  const auth: UploadAuthConfig = readUploadAuthConfig(dependencies.env ?? process.env);
  const loginLimiter = dependencies.loginLimiter ?? createRateLimiter({ limit: 5, windowMs: 15 * 60_000 });

  function getGallery(): Gallery {
    gallery ??= createDriveGallery(readDriveConfig(dependencies.env ?? process.env));
    return gallery;
  }

  /** Returns null when the path is not a gallery route, so the caller can continue routing. */
  return async function galleryApiHandler(request: Request, clientIp?: string): Promise<Response | null> {
    const pathname = new URL(request.url).pathname;
    const url = new URL(request.url);
    const canWrite = () => isAuthenticated(auth, request);

    if (pathname === "/api/upload/session") {
      if (request.method !== "GET") return methodNotAllowed("GET");
      return json({ ok: true, enabled: Boolean(auth.password), authenticated: canWrite() });
    }

    if (pathname === "/api/upload/login") {
      if (request.method !== "POST") return methodNotAllowed("POST");
      if (!auth.password) return json({ ok: false, message: "Загрузка фото отключена" }, 403);
      if (!loginLimiter.consume(clientIp ?? "unknown")) {
        return json({ ok: false, message: "Слишком много попыток. Попробуйте через 15 минут." }, 429);
      }
      const body = await readBoundedBody(request, MAX_JSON_BYTES);
      let password: unknown;
      try {
        password = body ? (JSON.parse(new TextDecoder().decode(body)) as { password?: unknown }).password : undefined;
      } catch {
        password = undefined;
      }
      if (!checkPassword(auth, password)) return json({ ok: false, message: "Неверный пароль" }, 401);
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "Set-Cookie": createSessionCookie(auth),
        },
      });
    }

    if (pathname === "/api/upload/logout") {
      if (request.method !== "POST") return methodNotAllowed("POST");
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json", "Set-Cookie": clearSessionCookie(auth) },
      });
    }

    try {
      if (pathname === "/api/albums") {
        if (request.method === "GET") {
          return json({ ok: true, albums: await getGallery().listAlbums() });
        }
        if (request.method === "POST") {
          if (!canWrite()) return json(UNAUTHORIZED, 401);
          const body = await readBoundedBody(request, MAX_JSON_BYTES);
          let input: unknown;
          try {
            if (!body) throw new Error("too large");
            input = JSON.parse(new TextDecoder().decode(body));
          } catch {
            return json({ ok: false, message: "Укажите название альбома" }, 400);
          }
          const title = normalizeAlbumTitle((input as { title?: unknown } | null)?.title);
          if (!title) return json({ ok: false, message: "Название альбома — от 1 до 80 символов" }, 400);
          return json({ ok: true, album: await getGallery().createAlbum(title) }, 201);
        }
        return methodNotAllowed("GET, POST");
      }

      const albumMatch = pathname.match(/^\/api\/albums\/([^/]+)\/photos$/);
      if (albumMatch) {
        const albumId = decodeURIComponent(albumMatch[1]!);
        if (request.method === "GET") {
          const photos = await getGallery().listPhotos(albumId);
          return photos ? json({ ok: true, photos }) : json(NOT_FOUND, 404);
        }
        if (request.method === "POST") {
          if (!canWrite()) return json(UNAUTHORIZED, 401);
          const body = await readBoundedBody(request, MAX_UPLOAD_REQUEST_BYTES);
          if (!body) return json({ ok: false, message: "Файл больше 20 МБ" }, 413);
          let form: FormData;
          try {
            form = await new Response(body, {
              headers: { "Content-Type": request.headers.get("Content-Type") ?? "" },
            }).formData();
          } catch {
            return json({ ok: false, message: "Не удалось прочитать файл" }, 400);
          }
          const photo = await readUpload(form.get("photo"), MAX_PHOTO_BYTES);
          const thumb = await readUpload(form.get("thumb"), MAX_THUMB_BYTES);
          if (!photo || photo === "invalid") {
            return json({ ok: false, message: "Поддерживаются фото JPEG, PNG и WebP до 20 МБ" }, 400);
          }
          const uploaded = await getGallery().uploadPhoto(
            albumId,
            photo,
            thumb && thumb !== "invalid" ? thumb : undefined,
          );
          return uploaded ? json({ ok: true, photo: uploaded }, 201) : json(NOT_FOUND, 404);
        }
        return methodNotAllowed("GET, POST");
      }

      const photoMatch = pathname.match(/^\/api\/photos\/([^/]+)$/);
      if (photoMatch) {
        if (request.method !== "GET") return methodNotAllowed("GET");
        const size = url.searchParams.get("size") === "thumb" ? "thumb" : "full";
        const content = await getGallery().getPhoto(decodeURIComponent(photoMatch[1]!), size);
        if (!content) return Response.json({ error: "Not found" }, { status: 404 });
        return new Response(content.body, {
          headers: {
            "Content-Type": content.contentType,
            "Cache-Control": "public, max-age=31536000, immutable",
            "X-Content-Type-Options": "nosniff",
          },
        });
      }
    } catch {
      return json(UNAVAILABLE, 503);
    }

    return null;
  };
}

export const handleGalleryApi = createGalleryApiHandler();
