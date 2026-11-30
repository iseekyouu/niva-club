import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { App } from "./App";

test("shows the club logo on the first screen", () => {
  const html = renderToStaticMarkup(<App />);

  expect(html).toContain('alt="Логотип Ниваклуба Новосибирска"');
  expect(html).toContain("niva-club-logo.png");
});

test("preserves all public club content from the original homepage", () => {
  const html = renderToStaticMarkup(<App />);

  expect(html).toContain("15 лет у руля");
  expect(html).toContain("Новосибирский клуб любителей отечественного автомобиля НИВА всех модификаций");
  expect(html).toContain("самый массовый и дружный клуб региона");

  for (const benefit of [
    "приятное общение с единомышленниками",
    "ежемесячные встречи",
    "мероприятия",
    "экспедиции",
    "соревнования",
    "советы по ремонту и эксплуатации",
    "помощь и взаимовыручка",
  ]) {
    expect(html).toContain(benefit);
  }

  expect(html).toContain('href="https://vk.com/nivansk_ru"');
  expect(html).toContain("#ниваклубнск");
  expect(html).toContain("#занасзавасизанивас");
  expect(html).toContain('href="tel:+79537601162"');
  expect(html).toContain('href="https://wa.me/79537601162"');
  expect(html).toContain("+7 953 760 11 62");
  expect(html).toContain("whatsapp-qr.svg");
});

test("renders the photo upload page on /upload", () => {
  const html = renderToStaticMarkup(<App path="/upload" />);

  expect(html).toContain("Загрузка фото");
  expect(html).toContain("Проверяем доступ");
  expect(html).not.toContain("15 лет у руля");
});

test("renders the albums list and a single album page", () => {
  expect(renderToStaticMarkup(<App path="/albums" />)).toContain("Фотоальбомы");
  const album = renderToStaticMarkup(<App path="/albums/abc_1234567890" />);
  expect(album).toContain("Альбом");
  expect(album).toContain('href="/albums"');
});

test("renders the privacy policy and links to it from the form and footer", () => {
  const privacy = renderToStaticMarkup(<App path="/privacy" />);
  expect(privacy).toContain("Политика обработки персональных данных");
  expect(privacy).toContain("152-ФЗ");
  expect(privacy).toContain("трансграничную передачу");

  const home = renderToStaticMarkup(<App />);
  expect(home.match(/href="\/privacy"/g)?.length).toBeGreaterThanOrEqual(2);
});
