import { useEffect, useRef, useState } from "react";
import type { ReactNode, TouchEvent } from "react";
import { hashtags, vkSearchUrl } from "./ClubContent";

export interface AlbumSummary {
  id: string;
  title: string;
  createdAt: string;
  photoCount: number;
  coverPhotoId?: string;
}

interface PhotoSummary {
  id: string;
  name: string;
  hasThumbnail: boolean;
}

const HOME_ALBUM_LIMIT = 3;

export function photoUrl(id: string, thumb = false): string {
  return `/api/photos/${encodeURIComponent(id)}${thumb ? "?size=thumb" : ""}`;
}

function albumUrl(id: string): string {
  return `/albums/${encodeURIComponent(id)}`;
}

function useAlbums() {
  const [albums, setAlbums] = useState<AlbumSummary[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/albums")
      .then(async (response) => {
        if (!response.ok) throw new Error("albums unavailable");
        const body = await response.json() as { albums: AlbumSummary[] };
        if (!cancelled) setAlbums(body.albums.filter((album) => album.photoCount > 0));
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, []);

  return { albums, failed };
}

function AlbumCard({ album }: { album: AlbumSummary }) {
  return (
    <li>
      <a className="album-card" href={albumUrl(album.id)}>
        <span className="album-card__cover">
          {album.coverPhotoId && <img src={photoUrl(album.coverPhotoId, true)} alt="" loading="lazy" />}
        </span>
        <span className="album-card__title">{album.title}</span>
        <span className="album-card__meta">{album.photoCount} фото</span>
      </a>
    </li>
  );
}

/** Homepage "club life" block: latest albums plus the club's VK page and hashtags. */
export function ClubLife() {
  const { albums } = useAlbums();
  const visible = albums?.slice(0, HOME_ALBUM_LIMIT) ?? [];

  return (
    <section className="club-life" id="community" aria-labelledby="club-life-title">
      <div className="club-life__heading">
        <div>
          <p className="eyebrow">Жизнь клуба</p>
          <h2 id="club-life-title">Смотри, как мы ездим, встречаемся и отдыхаем</h2>
        </div>
        {visible.length > 0 && <a className="intro-link" href="/albums">Все альбомы</a>}
      </div>
      {visible.length > 0 && (
        <ul className="album-grid">
          {visible.map((album) => <AlbumCard key={album.id} album={album} />)}
        </ul>
      )}
      <div className="club-life__social">
        <a className="social-link" href="https://vk.com/nivansk_ru" target="_blank" rel="noreferrer">
          Мы ВКонтакте <span aria-hidden="true">↗</span>
        </a>
        <div className="tag-list" aria-label="Хештеги клуба">
          {hashtags.map((tag) => (
            <a key={tag} href={vkSearchUrl(tag)} target="_blank" rel="noreferrer">{tag}</a>
          ))}
        </div>
      </div>
    </section>
  );
}

function GalleryShell({ children }: { children: ReactNode }) {
  return (
    <main className="page gallery-page">
      <header className="upload-header">
        <a href="/">← На главную</a>
      </header>
      {children}
    </main>
  );
}

export function AlbumsPage() {
  const { albums, failed } = useAlbums();

  return (
    <GalleryShell>
      <h1 className="gallery-title">Фотоальбомы</h1>
      {failed && <p className="gallery-note">Не удалось загрузить альбомы. Попробуйте обновить страницу.</p>}
      {albums === null && !failed && <p className="gallery-note">Загружаем…</p>}
      {albums?.length === 0 && <p className="gallery-note">Альбомов пока нет.</p>}
      {albums && albums.length > 0 && (
        <ul className="album-grid">
          {albums.map((album) => <AlbumCard key={album.id} album={album} />)}
        </ul>
      )}
    </GalleryShell>
  );
}

export function AlbumPage({ albumId }: { albumId: string }) {
  const [title, setTitle] = useState("");
  const [photos, setPhotos] = useState<PhotoSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch(`/api/albums/${encodeURIComponent(albumId)}/photos`).then(async (response) => {
        if (!response.ok) throw new Error("photos unavailable");
        return (await response.json() as { photos: PhotoSummary[] }).photos;
      }),
      fetch("/api/albums")
        .then(async (response) => (response.ok ? (await response.json() as { albums: AlbumSummary[] }).albums : []))
        .catch(() => [] as AlbumSummary[]),
    ])
      .then(([albumPhotos, albums]) => {
        if (cancelled) return;
        setPhotos(albumPhotos);
        const found = albums.find((album) => album.id === albumId);
        if (found) {
          setTitle(found.title);
          document.title = `${found.title} — Ниваклуб Новосибирск`;
        }
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [albumId]);

  return (
    <GalleryShell>
      <p className="eyebrow"><a href="/albums">Фотоальбомы</a></p>
      <h1 className="gallery-title">{title || "Альбом"}</h1>
      {failed && <p className="gallery-note">Альбом не найден или временно недоступен.</p>}
      {photos === null && !failed && <p className="gallery-note">Загружаем…</p>}
      {photos?.length === 0 && <p className="gallery-note">В альбоме пока нет фото.</p>}
      {photos && photos.length > 0 && (
        <ul className="photo-grid photo-grid--public">
          {photos.map((photo, index) => (
            <li key={photo.id}>
              <button type="button" onClick={() => setOpenIndex(index)} aria-label={`Открыть фото ${index + 1}`}>
                <img src={photoUrl(photo.id, photo.hasThumbnail)} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {photos && openIndex !== null && (
        <Lightbox photos={photos} index={openIndex} onChange={setOpenIndex} onClose={() => setOpenIndex(null)} />
      )}
    </GalleryShell>
  );
}

interface LightboxProps {
  photos: PhotoSummary[];
  index: number;
  onChange: (index: number) => void;
  onClose: () => void;
}

function Lightbox({ photos, index, onChange, onClose }: LightboxProps) {
  const touchStart = useRef<number | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const count = photos.length;
  const photo = photos[index]!;
  const prev = () => onChange((index - 1 + count) % count);
  const next = () => onChange((index + 1) % count);

  useEffect(() => {
    closeButton.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft") prev();
      if (event.key === "ArrowRight") next();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Preload neighbours so swiping feels instant.
  useEffect(() => {
    if (count < 2) return;
    for (const neighbour of [photos[(index + 1) % count]!, photos[(index - 1 + count) % count]!]) {
      new Image().src = photoUrl(neighbour.id);
    }
  }, [index, count, photos]);

  function onTouchStart(event: TouchEvent) {
    touchStart.current = event.touches[0]?.clientX ?? null;
  }

  function onTouchEnd(event: TouchEvent) {
    if (touchStart.current === null) return;
    const delta = (event.changedTouches[0]?.clientX ?? touchStart.current) - touchStart.current;
    touchStart.current = null;
    if (Math.abs(delta) < 50) return;
    if (delta > 0) prev();
    else next();
  }

  return (
    <div
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`Фото ${index + 1} из ${count}`}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      <img key={photo.id} className="lightbox__image" src={photoUrl(photo.id)} alt="" />
      <p className="lightbox__counter">{index + 1} / {count}</p>
      <button ref={closeButton} type="button" className="lightbox__close" onClick={onClose} aria-label="Закрыть">×</button>
      {count > 1 && (
        <>
          <button type="button" className="lightbox__nav lightbox__nav--prev" onClick={prev} aria-label="Предыдущее фото">‹</button>
          <button type="button" className="lightbox__nav lightbox__nav--next" onClick={next} aria-label="Следующее фото">›</button>
        </>
      )}
    </div>
  );
}
