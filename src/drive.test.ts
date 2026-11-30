import { expect, test } from "bun:test";
import {
  DriveConfigurationError,
  createDriveGallery,
  isDriveId,
  normalizeAlbumTitle,
  readDriveConfig,
  sniffImageType,
} from "./drive";

const config = {
  clientId: "client",
  clientSecret: "secret",
  refreshToken: "refresh",
  albumsFolderId: "root_folder_123",
};

test("reads Drive config and fails when any value is missing", () => {
  expect(readDriveConfig({
    GOOGLE_OAUTH_CLIENT_ID: " client ",
    GOOGLE_OAUTH_CLIENT_SECRET: "secret",
    GOOGLE_OAUTH_REFRESH_TOKEN: "refresh",
    GOOGLE_DRIVE_ALBUMS_FOLDER_ID: "root_folder_123",
  })).toEqual(config);
  expect(() => readDriveConfig({ GOOGLE_OAUTH_CLIENT_ID: "client" })).toThrow(DriveConfigurationError);
});

test("detects image types by signature", () => {
  expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe1]))).toBe("image/jpeg");
  expect(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
  expect(sniffImageType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
  expect(sniffImageType(new TextEncoder().encode("<svg></svg>"))).toBeNull();
});

test("normalizes album titles", () => {
  expect(normalizeAlbumTitle("  Выезд \n на Обь ")).toBe("Выезд на Обь");
  expect(normalizeAlbumTitle("")).toBeNull();
  expect(normalizeAlbumTitle(42)).toBeNull();
});

test("accepts only Drive-like ids", () => {
  expect(isDriveId("1RNAwq-Scsh3lWCdoz3JFC")).toBe(true);
  expect(isDriveId("x' or '1'='1")).toBe(false);
});

test("lists albums with photo counts and covers, and caches the result", async () => {
  const queries: string[] = [];
  const gallery = createDriveGallery(config, {
    getAccessToken: async () => "token",
    fetch: async (input) => {
      const query = new URL(String(input)).searchParams.get("q") ?? "";
      queries.push(query);
      if (query.includes("in parents")) {
        return Response.json({ files: [
          { id: "album_1234567890", name: "Алтай", createdTime: "2026-11-30T00:00:00Z" },
          { id: "album_empty_12345", name: "Пусто", createdTime: "2026-11-29T00:00:00Z" },
        ] });
      }
      return Response.json({ files: [
        { id: "photo_a_12345678", createdTime: "2026-11-30T01:00:00Z", parents: ["album_1234567890"] },
        { id: "photo_b_12345678", createdTime: "2026-11-30T02:00:00Z", parents: ["album_1234567890"] },
      ] });
    },
  });

  expect(await gallery.listAlbums()).toEqual([
    {
      id: "album_1234567890",
      title: "Алтай",
      createdAt: "2026-11-30T00:00:00Z",
      photoCount: 2,
      coverPhotoId: "photo_a_12345678",
    },
    { id: "album_empty_12345", title: "Пусто", createdAt: "2026-11-29T00:00:00Z", photoCount: 0, coverPhotoId: undefined },
  ]);
  await gallery.listAlbums();
  expect(queries).toHaveLength(2);
  expect(queries[0]).toContain("'root_folder_123' in parents");
});

test("refuses to list or upload into folders outside the albums root", async () => {
  const gallery = createDriveGallery(config, {
    getAccessToken: async () => "token",
    fetch: async () => Response.json({ files: [] }),
  });
  expect(await gallery.listPhotos("foreign_folder_123")).toBeNull();
  expect(await gallery.uploadPhoto("foreign_folder_123", {
    name: "a.jpg",
    type: "image/jpeg",
    data: new Uint8Array([0xff, 0xd8, 0xff]),
  })).toBeNull();
});
