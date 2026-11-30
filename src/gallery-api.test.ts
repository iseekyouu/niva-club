import { expect, test } from "bun:test";
import { createApiHandler } from "./api";
import type { Album, Gallery, Photo, PhotoUpload } from "./drive";
import { createGalleryApiHandler } from "./gallery-api";
import { createSessionCookie } from "./upload-auth";

const AUTH_ENV = { UPLOAD_PASSWORD: "club-secret" };
const SESSION = createSessionCookie({ password: AUTH_ENV.UPLOAD_PASSWORD, secureCookie: false }).split(";")[0]!;

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46]);
const ALBUM_ID = "album_1234567890";
const PHOTO_ID = "photo_1234567890";

function fakeGallery() {
  const albums: Album[] = [{ id: ALBUM_ID, title: "Алтай", createdAt: "2026-11-30T00:00:00Z", photoCount: 1, coverPhotoId: PHOTO_ID }];
  const uploads: { albumId: string; photo: PhotoUpload; thumb?: PhotoUpload }[] = [];
  const gallery: Gallery = {
    async listAlbums() { return albums; },
    async createAlbum(title) {
      const album = { id: "new_album_123456", title, createdAt: "2026-11-30T01:00:00Z", photoCount: 0 };
      albums.unshift(album);
      return album;
    },
    async listPhotos(albumId) {
      return albumId === ALBUM_ID ? [{ id: PHOTO_ID, name: "a.jpg", createdAt: "", hasThumbnail: true }] : null;
    },
    async uploadPhoto(albumId, photo, thumb) {
      if (albumId !== ALBUM_ID) return null;
      uploads.push({ albumId, photo, thumb });
      return { id: PHOTO_ID, name: photo.name, createdAt: "", hasThumbnail: Boolean(thumb) } satisfies Photo;
    },
    async getPhoto(photoId, size) {
      if (photoId !== PHOTO_ID) return null;
      return { body: new Blob([size]).stream(), contentType: "image/jpeg" };
    },
  };
  return { gallery, uploads };
}

function uploadRequest(albumId: string, files: Record<string, Blob | string>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(files)) {
    if (typeof value === "string") form.append(key, value);
    else form.append(key, value, `${key}.jpg`);
  }
  return new Request(`http://localhost/api/albums/${albumId}/photos`, { method: "POST", body: form, headers: { Cookie: SESSION } });
}

test("lists albums", async () => {
  const handler = createGalleryApiHandler({ gallery: fakeGallery().gallery, env: AUTH_ENV });
  const response = await handler(new Request("http://localhost/api/albums"));
  expect(response?.status).toBe(200);
  expect((await response!.json()).albums[0].title).toBe("Алтай");
});

test("creates an album with a normalized title and rejects empty ones", async () => {
  const handler = createGalleryApiHandler({ gallery: fakeGallery().gallery, env: AUTH_ENV });
  const create = (title: unknown) => {
    const body = JSON.stringify({ title });
    return handler(new Request("http://localhost/api/albums", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": String(new TextEncoder().encode(body).length), Cookie: SESSION },
      body,
    }));
  };

  const created = await create("  Зимний   выезд ");
  expect(created?.status).toBe(201);
  expect((await created!.json()).album.title).toBe("Зимний выезд");

  expect((await create("   "))?.status).toBe(400);
  expect((await create("я".repeat(81)))?.status).toBe(400);
});

test("uploads a JPEG photo with its thumbnail", async () => {
  const { gallery, uploads } = fakeGallery();
  const handler = createGalleryApiHandler({ gallery, env: AUTH_ENV });
  const response = await handler(uploadRequest(ALBUM_ID, { photo: new Blob([JPEG]), thumb: new Blob([JPEG]) }));
  expect(response?.status).toBe(201);
  expect(uploads).toHaveLength(1);
  expect(uploads[0]!.photo.type).toBe("image/jpeg");
  expect(uploads[0]!.photo.name).toBe("photo.jpg");
  expect(uploads[0]!.thumb).toBeDefined();
});

test("rejects files that are not images regardless of the declared type", async () => {
  const { gallery, uploads } = fakeGallery();
  const handler = createGalleryApiHandler({ gallery, env: AUTH_ENV });
  const fake = new Blob(["<script>alert(1)</script>"], { type: "image/jpeg" });
  const response = await handler(uploadRequest(ALBUM_ID, { photo: fake }));
  expect(response?.status).toBe(400);
  expect(uploads).toHaveLength(0);
});

test("returns 404 when uploading into an unknown album", async () => {
  const handler = createGalleryApiHandler({ gallery: fakeGallery().gallery, env: AUTH_ENV });
  const response = await handler(uploadRequest("missing_album_123", { photo: new Blob([JPEG]) }));
  expect(response?.status).toBe(404);
});

test("serves photos with long-lived caching and thumbnail selection", async () => {
  const handler = createGalleryApiHandler({ gallery: fakeGallery().gallery, env: AUTH_ENV });
  const thumb = await handler(new Request(`http://localhost/api/photos/${PHOTO_ID}?size=thumb`));
  expect(thumb?.status).toBe(200);
  expect(thumb?.headers.get("Cache-Control")).toContain("immutable");
  expect(await thumb!.text()).toBe("thumb");

  const missing = await handler(new Request("http://localhost/api/photos/unknown_photo_1"));
  expect(missing?.status).toBe(404);
});

test("reports the gallery as unavailable when Drive is not configured", async () => {
  const handler = createGalleryApiHandler({ env: {} });
  const response = await handler(new Request("http://localhost/api/albums"));
  expect(response?.status).toBe(503);
});

test("main API routes gallery paths and keeps 404 for unknown ones", async () => {
  const api = createApiHandler({ gallery: createGalleryApiHandler({ gallery: fakeGallery().gallery, env: AUTH_ENV }) });
  expect((await api(new Request("http://localhost/api/albums"))).status).toBe(200);
  expect((await api(new Request("http://localhost/api/albums/x/y/z"))).status).toBe(404);
});

test("rejects uploads larger than the limit even without Content-Length", async () => {
  const { gallery, uploads } = fakeGallery();
  const handler = createGalleryApiHandler({ gallery, env: AUTH_ENV });
  const big = new Uint8Array(23 * 1024 * 1024);
  big.set(JPEG);
  const response = await handler(uploadRequest(ALBUM_ID, { photo: new Blob([big]) }));
  expect(response?.status).toBe(413);
  expect(uploads).toHaveLength(0);
});

test("write endpoints require a valid upload session", async () => {
  const { gallery, uploads } = fakeGallery();
  const handler = createGalleryApiHandler({ gallery, env: AUTH_ENV });
  const form = new FormData();
  form.append("photo", new Blob([JPEG]), "a.jpg");
  const anonymous = await handler(new Request(`http://localhost/api/albums/${ALBUM_ID}/photos`, { method: "POST", body: form }));
  expect(anonymous?.status).toBe(401);
  const forged = await handler(new Request("http://localhost/api/albums", {
    method: "POST",
    headers: { Cookie: "upload_session=9999999999.forged" },
    body: JSON.stringify({ title: "x" }),
  }));
  expect(forged?.status).toBe(401);
  expect(uploads).toHaveLength(0);
});

test("logs in with the right password only and rate-limits attempts", async () => {
  const handler = createGalleryApiHandler({ gallery: fakeGallery().gallery, env: AUTH_ENV });
  const login = (password: string) => handler(new Request("http://localhost/api/upload/login", {
    method: "POST",
    body: JSON.stringify({ password }),
  }), "10.0.0.1");

  const wrong = await login("nope");
  expect(wrong?.status).toBe(401);
  const right = await login("club-secret");
  expect(right?.status).toBe(200);
  const cookie = right!.headers.get("Set-Cookie")!;
  expect(cookie).toContain("HttpOnly");
  expect(cookie).toContain("SameSite=Strict");

  const session = await handler(new Request("http://localhost/api/upload/session", {
    headers: { Cookie: cookie.split(";")[0]! },
  }));
  expect(await session!.json()).toMatchObject({ enabled: true, authenticated: true });

  for (let i = 0; i < 3; i += 1) await login("nope");
  expect((await login("club-secret"))?.status).toBe(429);
});

test("uploads are disabled when no password is configured", async () => {
  const handler = createGalleryApiHandler({ gallery: fakeGallery().gallery, env: {} });
  const session = await handler(new Request("http://localhost/api/upload/session"));
  expect(await session!.json()).toMatchObject({ enabled: false, authenticated: false });
  const login = await handler(new Request("http://localhost/api/upload/login", {
    method: "POST",
    body: JSON.stringify({ password: "" }),
  }));
  expect(login?.status).toBe(403);
});
