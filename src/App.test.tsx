import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { App } from "./App";

test("shows the original Nivansk logo in the page header", () => {
  const html = renderToStaticMarkup(<App />);

  expect(html).toContain("<img");
  expect(html).toContain('alt="Ниваклуб Новосибирск"');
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
});
