import "./index.css";
import { JoinForm } from "./JoinForm";

export function App() {
  return (
    <main className="page">
      <header className="header">
        <a className="brand" href="/" aria-label="Ниваклуб Новосибирск — главная">
          НИВАКЛУБ <span>НОВОСИБИРСК</span>
        </a>
      </header>
      <section className="intro" aria-labelledby="title">
        <p className="eyebrow">Люди. Дороги. Приключения.</p>
        <h1 id="title">Свои люди.<br />Общий маршрут.</h1>
        <p className="description">
          Клуб любителей Нивы в Новосибирске. Выезды, встречи
          и взаимовыручка — нас объединяет больше, чем автомобиль.
        </p>
        <a className="intro-link" href="#join">Вступить в клуб</a>
      </section>
      <JoinForm />
      <footer>Ниваклуб Новосибирск · nivansk.ru</footer>
    </main>
  );
}
