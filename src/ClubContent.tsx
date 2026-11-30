import whatsappQrUrl from "./assets/whatsapp-qr.svg";

const benefits = [
  {
    title: "приятное общение с единомышленниками",
    text: "Люди, которым не нужно объяснять, почему Нива — это не просто машина.",
  },
  {
    title: "ежемесячные встречи",
    text: "Регулярно собираемся вживую: знакомимся, делимся новостями и планами.",
  },
  {
    title: "мероприятия",
    text: "Клубные праздники и совместные события в течение всего года.",
  },
  {
    title: "экспедиции",
    text: "Дальние выезды колонной туда, куда одному ехать страшно или скучно.",
  },
  {
    title: "соревнования",
    text: "Возможность проверить себя и машину в дружеской борьбе.",
  },
  {
    title: "советы по ремонту и эксплуатации",
    text: "Опыт многих владельцев: подскажут, что сломалось и как это починить.",
  },
  {
    title: "помощь и взаимовыручка",
    text: "Застрял или сломался — свои помогут.",
  },
];

const joinSteps = [
  { title: "Заполни анкету", text: "Пара минут: имя, контакт, район и на чём ездишь." },
  { title: "Мы свяжемся с тобой", text: "Организаторы напишут или позвонят и всё расскажут." },
  { title: "Приходи на встречу", text: "Знакомься вживую — и вперёд, в первый выезд." },
];

export const hashtags = [
  "#ниваклуб",
  "#ниваклубнск",
  "#большежогова",
  "#слабоумиеиотвага",
  "#мыотдыхаем",
  "#мыжкатаемся",
  "#деревенскиепацаны",
  "#занасзавасизанивас",
  "#ниватоп",
  "#тольковперед",
];

export function vkSearchUrl(tag: string) {
  return `https://vk.com/feed?section=search&q=${encodeURIComponent(tag)}`;
}

export function Benefits() {
  return (
    <section className="benefits" id="benefits" aria-labelledby="benefits-title">
      <div className="benefits__heading">
        <p className="eyebrow eyebrow--dark">Вместе интереснее</p>
        <h2 id="benefits-title">Вступай в клуб — с нами весело</h2>
      </div>
      <ol className="benefit-grid">
        {benefits.map((benefit, index) => (
          <li key={benefit.title}>
            <span className="benefit-grid__number">{String(index + 1).padStart(2, "0")}</span>
            <strong>{benefit.title}</strong>
            <p>{benefit.text}</p>
          </li>
        ))}
        <li className="benefit-grid__cta">
          <strong>Всё это — для участников клуба</strong>
          <a className="button-dark" href="#join">Хочу в клуб</a>
        </li>
      </ol>
    </section>
  );
}

export function JoinSteps() {
  return (
    <ol className="step-list" id="how-to-join" aria-label="Как вступить">
      {joinSteps.map((step, index) => (
        <li key={step.title}>
          <span className="step-list__number">{index + 1}</span>
          <div>
            <strong>{step.title}</strong>
            <p>{step.text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function Contacts() {
  return (
    <section className="contacts" id="contacts" aria-labelledby="contacts-title">
      <div className="contacts__copy">
        <p className="eyebrow">Всегда на связи</p>
        <h2 id="contacts-title">Есть вопрос? Позвони или напиши</h2>
        <p className="contacts__lead">Мы всегда рады общению, новым участникам и сотрудничеству.</p>
        <a className="contact-phone" href="tel:+79537601162">+7 953 760 11 62</a>
        <a className="button-primary contact-whatsapp" href="https://wa.me/79537601162" target="_blank" rel="noreferrer">
          Написать в WhatsApp <span aria-hidden="true">↗</span>
        </a>
      </div>
      <figure className="contact-qr">
        <img src={whatsappQrUrl} alt="QR-код для чата в WhatsApp: +7 953 760 11 62" width="240" height="240" />
        <figcaption>
          <strong>Наведи камеру телефона</strong>
          <span>и сразу откроется чат в WhatsApp</span>
        </figcaption>
      </figure>
    </section>
  );
}
