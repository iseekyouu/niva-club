import "./index.css";
import { Benefits, Contacts } from "./ClubContent";
import { JoinForm } from "./JoinForm";
import heroLogoUrl from "./assets/niva-club-logo.png";
import { AlbumPage, AlbumsPage, ClubLife } from "./Gallery";
import { PrivacyPage } from "./PrivacyPage";
import { UploadPage } from "./UploadPage";

export interface AppProps {
  path?: string;
}

function currentPath(): string {
  return typeof window === "undefined" ? "/" : window.location.pathname;
}

/**
 * Hero picture slot. Shows the big club logo until the club picks a photo;
 * set HERO_PHOTO_URL to switch to the photo.
 */
const HERO_PHOTO_URL: string | undefined = undefined;

function HeroMedia() {
  if (HERO_PHOTO_URL) {
    return (
      <div className="intro__media">
        <img src={HERO_PHOTO_URL} alt="Нивы клуба на выезде" />
      </div>
    );
  }
  return (
    <div className="intro__media intro__media--logo">
      <svg className="intro__media-lines" viewBox="0 0 600 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {Array.from({ length: 12 }, (_, index) => {
          const r = 60 + index * 40;
          return (
            <path
              key={index}
              d={`M ${300 - r} 330 C ${300 - r} ${210 - index * 18}, ${300 + r * 0.6} ${180 - index * 22}, ${300 + r} 310 S ${300 - r * 0.2} ${470 + index * 20}, ${300 - r} 330 Z`}
            />
          );
        })}
      </svg>
      <img className="intro__logo" src={heroLogoUrl} alt="Логотип Ниваклуба Новосибирска" />
    </div>
  );
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function App({ path = currentPath() }: AppProps) {
  const route = path.replace(/\/+$/, "") || "/";
  if (route === "/upload") return <UploadPage />;
  if (route === "/albums") return <AlbumsPage />;
  if (route === "/privacy") return <PrivacyPage />;
  const albumMatch = route.match(/^\/albums\/([^/]+)$/);
  if (albumMatch) return <AlbumPage albumId={safeDecode(albumMatch[1]!)} />;

  return (
    <main className="page">
      <header className="header">
        <nav aria-label="Основная навигация">
          <a href="#benefits">О клубе</a>
          <a href="#community">Жизнь клуба</a>
          <a href="/albums">Фото</a>
          <a href="#contacts">Контакты</a>
          <a className="nav-cta" href="#join">Вступить</a>
        </nav>
      </header>
      <section className="intro" aria-labelledby="title">
        <div className="intro__grid">
          <div className="intro__copy">
            <p className="eyebrow">15 лет у руля</p>
            <h1 id="title">Свои люди.<br />Общий маршрут.</h1>
            <div className="description">
              <p>Новосибирский клуб любителей отечественного автомобиля НИВА всех модификаций.</p>
              <p>Ниваклуб Новосибирска — самый массовый и дружный клуб региона!</p>
            </div>
            <div className="intro__actions">
              <a className="button-primary" href="#join">Вступить в клуб</a>
              <a className="intro-link" href="#how-to-join">Как это работает</a>
            </div>
          </div>
          <HeroMedia />
        </div>
        <ul className="intro__facts" aria-label="Клуб в цифрах">
          <li><strong>15 лет</strong><span>клубу и его традициям</span></li>
          <li><strong>Каждый месяц</strong><span>встречи участников</span></li>
          <li><strong>№1 в регионе</strong><span>самый массовый клуб Нив</span></li>
        </ul>
      </section>
      <Benefits />
      <ClubLife />
      <JoinForm />
      <Contacts />
      <footer>Ниваклуб Новосибирск · <a href="/privacy">Политика обработки персональных данных</a></footer>
    </main>
  );
}
