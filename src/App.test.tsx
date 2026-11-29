import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { App } from "./App";

test("shows the original Nivansk logo in the page header", () => {
  const html = renderToStaticMarkup(<App />);

  expect(html).toContain("<img");
  expect(html).toContain('alt="Ниваклуб Новосибирск"');
  expect(html).toContain("niva-club-logo.png");
});
