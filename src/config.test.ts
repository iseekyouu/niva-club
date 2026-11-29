import { expect, test } from "bun:test";

test("example environment declares Google Sheets settings without credentials", async () => {
  const example = await Bun.file(new URL("../.env.example", import.meta.url)).text();
  const values = Object.fromEntries(
    example
      .split(/\r?\n/)
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => {
        const separator = line.indexOf("=");
        return [line.slice(0, separator), line.slice(separator + 1)];
      }),
  );

  expect(values.GOOGLE_SHEET_ID).toBe("");
  expect(values.GOOGLE_SHEET_RANGE).toBe("Заявки!A:J");
  expect(values.GOOGLE_SERVICE_ACCOUNT_EMAIL).toBe("");
  expect(values.GOOGLE_PRIVATE_KEY).toBe("");
  expect(example).not.toContain("BEGIN PRIVATE KEY");
});
