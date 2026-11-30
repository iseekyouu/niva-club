import { OAuth2Client } from "google-auth-library";

const DRIVE_API = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD_API = "https://www.googleapis.com/upload/drive/v3";
const FOLDER_MIME = "application/vnd.google-apps.folder";
const REQUEST_TIMEOUT_MS = 30_000;
const ALBUMS_TTL_MS = 30_000;

export const MAX_ALBUM_TITLE_LENGTH = 80;
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type AllowedImageType = (typeof ALLOWED_IMAGE_TYPES)[number];

export interface DriveConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  albumsFolderId: string;
}

export interface Album {
  id: string;
  title: string;
  createdAt: string;
  photoCount: number;
  /** First photo of the album, used as its cover. */
  coverPhotoId?: string;
}

export interface Photo {
  id: string;
  name: string;
  createdAt: string;
  width?: number;
  height?: number;
  hasThumbnail: boolean;
}

export interface PhotoUpload {
  name: string;
  type: AllowedImageType;
  data: Uint8Array<ArrayBuffer>;
}

export interface PhotoContent {
  body: ReadableStream<Uint8Array>;
  contentType: string;
}

export interface Gallery {
  listAlbums(): Promise<Album[]>;
  createAlbum(title: string): Promise<Album>;
  listPhotos(albumId: string): Promise<Photo[] | null>;
  uploadPhoto(albumId: string, photo: PhotoUpload, thumbnail?: PhotoUpload): Promise<Photo | null>;
  getPhoto(photoId: string, size: "full" | "thumb"): Promise<PhotoContent | null>;
}

export class DriveConfigurationError extends Error {
  constructor() {
    super("Google Drive configuration is incomplete");
    this.name = "DriveConfigurationError";
  }
}

export class DriveRequestError extends Error {
  constructor(readonly status: number) {
    super(`Google Drive request failed with status ${status}`);
    this.name = "DriveRequestError";
  }
}

export function readDriveConfig(env: Record<string, string | undefined>): DriveConfig {
  const config = {
    clientId: env.GOOGLE_OAUTH_CLIENT_ID?.trim() ?? "",
    clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ?? "",
    refreshToken: env.GOOGLE_OAUTH_REFRESH_TOKEN?.trim() ?? "",
    albumsFolderId: env.GOOGLE_DRIVE_ALBUMS_FOLDER_ID?.trim() ?? "",
  };
  if (Object.values(config).some((value) => !value)) throw new DriveConfigurationError();
  return config;
}

/** Normalizes an album title; returns null when it is empty or too long. */
export function normalizeAlbumTitle(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const title = input.replace(/\s+/g, " ").trim();
  if (!title || title.length > MAX_ALBUM_TITLE_LENGTH) return null;
  return title;
}

/** Detects the real image type from the file signature instead of trusting the browser. */
export function sniffImageType(data: Uint8Array): AllowedImageType | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
  if (
    data.length >= 8
    && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((byte, index) => data[index] === byte)
  ) return "image/png";
  if (
    data.length >= 12
    && String.fromCharCode(...data.subarray(0, 4)) === "RIFF"
    && String.fromCharCode(...data.subarray(8, 12)) === "WEBP"
  ) return "image/webp";
  return null;
}

/** Drive IDs are URL-safe base64-like strings; anything else never reaches the Drive query. */
export function isDriveId(value: string): boolean {
  return /^[A-Za-z0-9_-]{10,200}$/.test(value);
}

function escapeQuery(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

interface DriveFile {
  id: string;
  name: string;
  mimeType?: string;
  createdTime: string;
  parents?: string[];
  appProperties?: Record<string, string>;
  imageMediaMetadata?: { width?: number; height?: number };
}

function toPhoto(file: DriveFile): Photo {
  return {
    id: file.id,
    name: file.name,
    createdAt: file.createdTime,
    width: file.imageMediaMetadata?.width,
    height: file.imageMediaMetadata?.height,
    hasThumbnail: Boolean(file.appProperties?.thumb),
  };
}

export interface DriveDependencies {
  getAccessToken?: () => Promise<string>;
  fetch?: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
  now?: () => number;
}

export function createDriveGallery(config: DriveConfig, dependencies: DriveDependencies = {}): Gallery {
  const fetchImpl = dependencies.fetch ?? globalThis.fetch;
  const now = dependencies.now ?? Date.now;
  const getAccessToken = dependencies.getAccessToken ?? (() => {
    const client = new OAuth2Client({ clientId: config.clientId, clientSecret: config.clientSecret });
    client.setCredentials({ refresh_token: config.refreshToken });
    return async () => {
      const { token } = await client.getAccessToken();
      if (!token) throw new DriveRequestError(401);
      return token;
    };
  })();

  let albumsCache: { expiresAt: number; albums: Album[] } | null = null;
  const photoMeta = new Map<string, DriveFile>();

  async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
    const token = await getAccessToken();
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    const response = await fetchImpl(url, {
      ...init,
      headers,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new DriveRequestError(response.status);
    }
    return response;
  }

  async function driveJson<T>(url: string, init?: RequestInit): Promise<T> {
    return await (await driveFetch(url, init)).json() as T;
  }

  async function listFiles(query: string, fields: string, orderBy: string): Promise<DriveFile[]> {
    const files: DriveFile[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({
        q: query,
        fields: `nextPageToken,files(${fields})`,
        orderBy,
        pageSize: "1000",
        spaces: "drive",
      });
      if (pageToken) params.set("pageToken", pageToken);
      const page = await driveJson<{ files?: DriveFile[]; nextPageToken?: string }>(`${DRIVE_API}/files?${params}`);
      files.push(...(page.files ?? []));
      pageToken = page.nextPageToken;
    } while (pageToken);
    return files;
  }

  async function getFile(id: string, fields: string): Promise<DriveFile | null> {
    try {
      return await driveJson<DriveFile>(`${DRIVE_API}/files/${id}?fields=${encodeURIComponent(fields)}`);
    } catch (error) {
      if (error instanceof DriveRequestError && error.status === 404) return null;
      throw error;
    }
  }

  async function isAlbum(albumId: string): Promise<boolean> {
    if (!isDriveId(albumId)) return false;
    const albums = await listAlbums();
    return albums.some((album) => album.id === albumId);
  }

  async function uploadFile(
    upload: PhotoUpload,
    parentId: string,
    appProperties: Record<string, string>,
  ): Promise<DriveFile> {
    const metadata = { name: upload.name, mimeType: upload.type, parents: [parentId], appProperties };
    const form = new FormData();
    form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
    form.append("file", new Blob([upload.data], { type: upload.type }));
    return await driveJson<DriveFile>(
      `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,createdTime,appProperties,imageMediaMetadata(width,height)`,
      { method: "POST", body: form },
    );
  }

  async function listAlbums(): Promise<Album[]> {
    if (albumsCache && albumsCache.expiresAt > now()) return albumsCache.albums;
    const folders = await listFiles(
      `'${escapeQuery(config.albumsFolderId)}' in parents and mimeType = '${FOLDER_MIME}' and trashed = false`,
      "id,name,createdTime",
      "createdTime desc",
    );
    const photos = folders.length === 0 ? [] : await listFiles(
      "trashed = false and appProperties has { key='kind' and value='photo' }",
      "id,createdTime,parents",
      "createdTime",
    );
    const byAlbum = new Map<string, string[]>();
    for (const photo of photos) {
      for (const parent of photo.parents ?? []) {
        const list = byAlbum.get(parent) ?? [];
        list.push(photo.id);
        byAlbum.set(parent, list);
      }
    }
    const albums = folders.map((folder) => {
      const photoIds = byAlbum.get(folder.id) ?? [];
      return {
        id: folder.id,
        title: folder.name,
        createdAt: folder.createdTime,
        photoCount: photoIds.length,
        coverPhotoId: photoIds[0],
      };
    });
    albumsCache = { expiresAt: now() + ALBUMS_TTL_MS, albums };
    return albums;
  }

  return {
    listAlbums,

    async createAlbum(title) {
      const folder = await driveJson<DriveFile>(`${DRIVE_API}/files?fields=id,name,createdTime`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: title, mimeType: FOLDER_MIME, parents: [config.albumsFolderId] }),
      });
      albumsCache = null;
      return { id: folder.id, title: folder.name, createdAt: folder.createdTime, photoCount: 0 };
    },

    async listPhotos(albumId) {
      if (!(await isAlbum(albumId))) return null;
      const files = await listFiles(
        `'${escapeQuery(albumId)}' in parents and trashed = false and appProperties has { key='kind' and value='photo' }`,
        "id,name,createdTime,appProperties,imageMediaMetadata(width,height)",
        "createdTime",
      );
      for (const file of files) photoMeta.set(file.id, file);
      return files.map(toPhoto);
    },

    async uploadPhoto(albumId, photo, thumbnail) {
      if (!(await isAlbum(albumId))) return null;
      let file = await uploadFile(photo, albumId, { kind: "photo" });
      if (thumbnail) {
        try {
          const thumb = await uploadFile(
            { ...thumbnail, name: `thumb-${photo.name}` },
            albumId,
            { kind: "thumb", photo: file.id },
          );
          file = await driveJson<DriveFile>(
            `${DRIVE_API}/files/${file.id}?fields=id,name,createdTime,appProperties,imageMediaMetadata(width,height)`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ appProperties: { thumb: thumb.id } }),
            },
          );
        } catch {
          // The full-size photo is already saved; the gallery falls back to it without a thumbnail.
        }
      }
      photoMeta.set(file.id, file);
      albumsCache = null;
      return toPhoto(file);
    },

    async getPhoto(photoId, size) {
      if (!isDriveId(photoId)) return null;
      let meta = photoMeta.get(photoId);
      if (!meta) {
        const file = await getFile(photoId, "id,name,createdTime,mimeType,parents,appProperties");
        if (!file || file.appProperties?.kind !== "photo") return null;
        meta = file;
        photoMeta.set(photoId, file);
      }
      const targetId = size === "thumb" && meta.appProperties?.thumb ? meta.appProperties.thumb : photoId;
      const response = await driveFetch(`${DRIVE_API}/files/${targetId}?alt=media`);
      if (!response.body) return null;
      return {
        body: response.body,
        contentType: response.headers.get("Content-Type") ?? "application/octet-stream",
      };
    },
  };
}
