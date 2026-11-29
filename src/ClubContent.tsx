const benefits = [
  "приятное общение с единомышленниками",
  "ежемесячные встречи",
  "мероприятия",
  "экспедиции",
  "соревнования",
  "советы по ремонту и эксплуатации",
  "помощь и взаимовыручка",
];

const hashtags = [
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

function vkSearchUrl(tag: string) {
  return `https://vk.com/feed?section=search&q=${encodeURIComponent(tag)}`;
}

export function Benefits() {
  return (
    <section className="benefits" id="benefits" aria-labelledby="benefits-title">
      <div className="section-heading">
        <p className="section-number">01</p>
        <div>
          <p className="eyebrow eyebrow--dark">Вместе интереснее</p>
          <h2 id="benefits-title">Вступай в клуб.<br />С нами весело.</h2>
        </div>
      </div>
      <ol className="benefit-list">
        {benefits.map((benefit, index) => (
          <li key={benefit}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            {benefit}
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Community() {
  return (
    <section className="community" id="community" aria-labelledby="community-title">
      <div className="community__copy">
        <p className="eyebrow">Клуб в сети</p>
        <h2 id="community-title">Смотри, как мы ездим,<br />встречаемся и отдыхаем.</h2>
        <a className="social-link" href="https://vk.com/nivansk_ru" target="_blank" rel="noreferrer">
          Мы ВКонтакте <span aria-hidden="true">↗</span>
        </a>
      </div>
      <div className="tag-list" aria-label="Хештеги клуба">
        {hashtags.map((tag) => (
          <a key={tag} href={vkSearchUrl(tag)} target="_blank" rel="noreferrer">{tag}</a>
        ))}
      </div>
    </section>
  );
}

export function Contacts() {
  return (
    <section className="contacts" id="contacts" aria-labelledby="contacts-title">
      <div>
        <p className="eyebrow eyebrow--dark">Всегда на связи</p>
        <h2 id="contacts-title">Есть вопрос?<br />Позвони или напиши.</h2>
        <p>Мы всегда рады общению, новым участникам и сотрудничеству.</p>
      </div>
      <div className="contact-actions">
        <a className="contact-phone" href="tel:+79537601162">+7 953 760 11 62</a>
        <a className="contact-whatsapp" href="https://wa.me/79537601162" target="_blank" rel="noreferrer">
          Написать в WhatsApp <span aria-hidden="true">↗</span>
        </a>
      </div>
    </section>
  );
}
