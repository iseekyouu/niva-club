import { useCallback, useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";

interface Album {
  id: string;
  title: string;
  createdAt: string;
}

interface Photo {
  id: string;
  name: string;
  hasThumbnail: boolean;
}

type FileStatus = "waiting" | "processing" | "uploading" | "done" | "error";

interface QueueItem {
  key: string;
  file: File;
  status: FileStatus;
  message?: string;
}

const FULL_MAX_SIDE = 2560;
const THUMB_MAX_SIDE = 640;
const MAX_SOURCE_BYTES = 60 * 1024 * 1024;

const STATUS_LABELS: Record<FileStatus, string> = {
  waiting: "в очереди",
  processing: "подготовка",
  uploading: "загрузка",
  done: "загружено",
  error: "ошибка",
};

async function readMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body = await response.json() as { message?: unknown };
    return typeof body.message === "string" ? body.message : fallback;
  } catch {
    return fallback;
  }
}

interface EncodedImage {
  blob: Blob;
  extension: "webp" | "jpg";
}

/**
 * Re-encodes the photo as WebP (JPEG where the browser cannot encode WebP):
 * shrinks huge camera files, applies EXIF rotation and strips metadata such as
 * GPS coordinates before anything leaves the browser.
 */
async function resizeImage(file: File, maxSide: number, quality: number): Promise<EncodedImage> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas unavailable");
    context.drawImage(bitmap, 0, 0, width, height);
    const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    // Older Safari silently falls back to PNG for unsupported types, so check what we actually got.
    const webp = await encode("image/webp");
    if (webp && webp.type === "image/webp") return { blob: webp, extension: "webp" };
    const jpeg = await encode("image/jpeg");
    if (!jpeg) throw new Error("encode failed");
    return { blob: jpeg, extension: "jpg" };
  } finally {
    bitmap.close();
  }
}

function photoFileName(name: string, extension: string): string {
  const base = name.replace(/\.[^.]+$/, "") || "photo";
  return `${base}.${extension}`;
}

type SessionState = "checking" | "disabled" | "login" | "ready";

export function UploadPage() {
  const [session, setSession] = useState<SessionState>("checking");

  useEffect(() => {
    fetch("/api/upload/session")
      .then(async (response) => {
        const body = await response.json() as { enabled?: boolean; authenticated?: boolean };
        if (!body.enabled) setSession("disabled");
        else setSession(body.authenticated ? "ready" : "login");
      })
      .catch(() => setSession("login"));
  }, []);

  if (session === "ready") return <UploadWorkspace onLogout={() => setSession("login")} />;

  return (
    <main className="page upload-page">
      <header className="upload-header">
        <a href="/">← На главную</a>
        <h1>Загрузка фото</h1>
      </header>
      {session === "checking" && <p className="gallery-note">Проверяем доступ…</p>}
      {session === "disabled" && <p className="gallery-note">Загрузка фото сейчас отключена.</p>}
      {session === "login" && <UploadLogin onSuccess={() => setSession("ready")} />}
    </main>
  );
}

function UploadLogin({ onSuccess }: { onSuccess: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/upload/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (!response.ok) throw new Error(await readMessage(response, "Не удалось войти"));
      onSuccess();
    } catch (loginError) {
      setError(loginError instanceof Error ? loginError.message : "Не удалось войти");
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="upload-panel" aria-labelledby="login-heading">
      <h2 id="login-heading">Вход для организаторов</h2>
      <form className="upload-inline" onSubmit={submit}>
        <div className="form-field">
          <label htmlFor="upload-password">Пароль</label>
          <input
            id="upload-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </div>
        <button type="submit" disabled={pending || !password}>{pending ? "Входим…" : "Войти"}</button>
      </form>
      {error && <p className="form-status form-status--error" role="alert">{error}</p>}
    </section>
  );
}

function UploadWorkspace({ onLogout }: { onLogout: () => void }) {
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const [albumsError, setAlbumsError] = useState("");
  const [albumId, setAlbumId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [photosError, setPhotosError] = useState("");

  const loadAlbums = useCallback(async () => {
    setAlbumsError("");
    try {
      const response = await fetch("/api/albums");
      if (!response.ok) throw new Error(await readMessage(response, "Не удалось загрузить альбомы"));
      const body = await response.json() as { albums: Album[] };
      setAlbums(body.albums);
      setAlbumId((current) => current || body.albums[0]?.id || "");
    } catch (error) {
      setAlbumsError(error instanceof Error ? error.message : "Не удалось загрузить альбомы");
    }
  }, []);

  const loadPhotos = useCallback(async (id: string) => {
    setPhotosError("");
    if (!id) {
      setPhotos([]);
      return;
    }
    try {
      const response = await fetch(`/api/albums/${encodeURIComponent(id)}/photos`);
      if (!response.ok) throw new Error(await readMessage(response, "Не удалось загрузить фото альбома"));
      const body = await response.json() as { photos: Photo[] };
      setPhotos(body.photos);
    } catch (error) {
      setPhotos([]);
      setPhotosError(error instanceof Error ? error.message : "Не удалось загрузить фото альбома");
    }
  }, []);

  useEffect(() => { void loadAlbums(); }, [loadAlbums]);
  useEffect(() => { void loadPhotos(albumId); }, [albumId, loadPhotos]);

  async function createAlbum(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating) return;
    setCreating(true);
    setCreateError("");
    try {
      const response = await fetch("/api/albums", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: newTitle }),
      });
      if (!response.ok) throw new Error(await readMessage(response, "Не удалось создать альбом"));
      const body = await response.json() as { album: Album };
      setAlbums((current) => [body.album, ...(current ?? [])]);
      setAlbumId(body.album.id);
      setNewTitle("");
    } catch (error) {
      setCreateError(error instanceof Error ? error.message : "Не удалось создать альбом");
    } finally {
      setCreating(false);
    }
  }

  function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    setQueue((current) => [
      ...current.filter((item) => item.status !== "done"),
      ...files.map((file) => ({ key: crypto.randomUUID(), file, status: "waiting" as const })),
    ]);
  }

  function updateItem(key: string, patch: Partial<QueueItem>) {
    setQueue((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  }

  async function uploadOne(item: QueueItem): Promise<boolean> {
    if (item.file.size > MAX_SOURCE_BYTES) {
      updateItem(item.key, { status: "error", message: "файл больше 60 МБ" });
      return false;
    }
    updateItem(item.key, { status: "processing", message: undefined });
    let full: EncodedImage;
    let thumb: EncodedImage;
    try {
      full = await resizeImage(item.file, FULL_MAX_SIDE, 0.82);
      thumb = await resizeImage(item.file, THUMB_MAX_SIDE, 0.75);
    } catch {
      updateItem(item.key, {
        status: "error",
        message: "браузер не смог открыть файл — сохраните фото в JPEG или WebP",
      });
      return false;
    }

    updateItem(item.key, { status: "uploading" });
    const form = new FormData();
    form.append("photo", full.blob, photoFileName(item.file.name, full.extension));
    form.append("thumb", thumb.blob, photoFileName(item.file.name, thumb.extension));
    try {
      const response = await fetch(`/api/albums/${encodeURIComponent(albumId)}/photos`, {
        method: "POST",
        body: form,
      });
      if (!response.ok) throw new Error(await readMessage(response, "не удалось загрузить"));
      updateItem(item.key, { status: "done" });
      return true;
    } catch (error) {
      updateItem(item.key, {
        status: "error",
        message: error instanceof Error ? error.message : "не удалось загрузить",
      });
      return false;
    }
  }

  async function uploadAll() {
    if (uploading || !albumId) return;
    setUploading(true);
    try {
      for (const item of queue) {
        if (item.status === "done") continue;
        await uploadOne(item);
      }
    } finally {
      setUploading(false);
      await loadPhotos(albumId);
    }
  }

  const pending = queue.filter((item) => item.status !== "done").length;
  const selectedAlbum = albums?.find((album) => album.id === albumId);

  return (
    <main className="page upload-page">
      <header className="upload-header">
        <div className="upload-header__nav">
          <a href="/">← На главную</a>
          <button type="button" className="upload-logout" onClick={() => {
            void fetch("/api/upload/logout", { method: "POST" }).finally(onLogout);
          }}>Выйти</button>
        </div>
        <h1>Загрузка фото</h1>
        <p>Фото сохраняются в альбомы клуба на Google Диске. Перед загрузкой браузер уменьшает
          их до 2560 пикселей, сжимает в WebP и удаляет метаданные, включая геолокацию.</p>
      </header>

      <section className="upload-panel" aria-labelledby="album-heading">
        <h2 id="album-heading">1. Альбом</h2>
        {albumsError && <p className="form-status form-status--error" role="alert">{albumsError}</p>}
        {albums === null && !albumsError && <p>Загружаем альбомы…</p>}
        {albums && albums.length > 0 && (
          <div className="form-field">
            <label htmlFor="album">Выберите альбом</label>
            <select id="album" value={albumId} onChange={(event) => setAlbumId(event.target.value)}>
              {albums.map((album) => <option key={album.id} value={album.id}>{album.title}</option>)}
            </select>
          </div>
        )}
        <form className="upload-inline" onSubmit={createAlbum}>
          <div className="form-field">
            <label htmlFor="new-album">{albums?.length ? "Или создайте новый" : "Создайте первый альбом"}</label>
            <input
              id="new-album"
              value={newTitle}
              maxLength={80}
              placeholder="Например: Покатушка в Горном Алтае, май 2026"
              onChange={(event) => setNewTitle(event.target.value)}
            />
          </div>
          <button type="submit" disabled={creating || !newTitle.trim()}>
            {creating ? "Создаём…" : "Создать альбом"}
          </button>
        </form>
        {createError && <p className="form-status form-status--error" role="alert">{createError}</p>}
      </section>

      <section className="upload-panel" aria-labelledby="files-heading">
        <h2 id="files-heading">2. Фото{selectedAlbum ? ` → ${selectedAlbum.title}` : ""}</h2>
        <label className={`upload-drop${albumId ? "" : " upload-drop--disabled"}`}>
          <input type="file" accept="image/*" multiple disabled={!albumId || uploading} onChange={selectFiles} />
          <span>{albumId ? "Выбрать фото" : "Сначала выберите или создайте альбом"}</span>
        </label>
        {queue.length > 0 && (
          <ul className="upload-queue">
            {queue.map((item) => (
              <li key={item.key} className={`upload-queue__item upload-queue__item--${item.status}`}>
                <span>{item.file.name}</span>
                <span>{STATUS_LABELS[item.status]}{item.message ? `: ${item.message}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="form-actions">
          <button type="button" disabled={!albumId || uploading || pending === 0} onClick={() => void uploadAll()}>
            {uploading ? "Загружаем…" : `Загрузить${pending ? ` (${pending})` : ""}`}
          </button>
        </div>
      </section>

      {albumId && (
        <section className="upload-panel" aria-labelledby="photos-heading">
          <h2 id="photos-heading">В альбоме: {photos.length}</h2>
          {photosError && <p className="form-status form-status--error" role="alert">{photosError}</p>}
          <div className="photo-grid">
            {photos.map((photo) => (
              <a key={photo.id} href={`/api/photos/${photo.id}`} target="_blank" rel="noreferrer">
                <img
                  src={`/api/photos/${photo.id}${photo.hasThumbnail ? "?size=thumb" : ""}`}
                  alt={photo.name}
                  loading="lazy"
                />
              </a>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
