import "./index.css";
import { Benefits, Community, Contacts } from "./ClubContent";
import { JoinForm } from "./JoinForm";
import logoUrl from "./assets/niva-club-logo.png";

export function App() {
  return (
    <main className="page">
      <header className="header">
        <a className="brand" href="/" aria-label="Ниваклуб Новосибирск — главная">
          <img src={logoUrl} alt="Ниваклуб Новосибирск" />
        </a>
        <nav aria-label="Основная навигация">
          <a href="#benefits">О клубе</a>
          <a href="#community">ВКонтакте</a>
          <a href="#join">Вступить</a>
          <a href="#contacts">Контакты</a>
        </nav>
      </header>
      <section className="intro" aria-labelledby="title">
        <p className="eyebrow">15 лет у руля</p>
        <h1 id="title">Свои люди.<br />Общий маршрут.</h1>
        <div className="intro__details">
          <div className="description">
            <p>Новосибирский клуб любителей отечественного автомобиля НИВА всех модификаций.</p>
            <p>Ниваклуб Новосибирска — самый массовый и дружный клуб региона!</p>
          </div>
          <a className="intro-link" href="#join">Вступить в клуб</a>
        </div>
      </section>
      <Benefits />
      <Community />
      <JoinForm />
      <Contacts />
      <footer>Ниваклуб Новосибирск · nivansk.ru</footer>
    </main>
  );
}
