import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  createJoinSubmissionController,
  JoinForm,
  submitJoinForm,
  type JoinFormValues,
} from "./JoinForm";

const values: JoinFormValues = {
  submissionId: "123e4567-e89b-42d3-a456-426614174000",
  fullName: "Иван Петров",
  contact: "+7 900 000-00-00",
  district: "Заельцовский",
  birthDate: "1990-05-17",
  meetingCount: "один раз",
  vehicle: "Lada Niva Travel",
  wantsMaxGroup: true,
  consent: true,
  website: "",
};

test("renders every membership field, consent, honeypot, and submit button", () => {
  const html = renderToStaticMarkup(<JoinForm />);

  for (const name of [
    "fullName",
    "contact",
    "district",
    "birthDate",
    "meetingCount",
    "vehicle",
    "wantsMaxGroup",
    "consent",
    "website",
  ]) {
    expect(html).toContain(`name="${name}"`);
  }
  expect(html).toContain("Фамилия и имя");
  expect(html).toContain("Как с вами связаться");
  expect(html).toContain("Район проживания");
  expect(html).toContain("Дата рождения");
  expect(html).toContain("Сколько раз были на встречах");
  expect(html).toContain("Каким автомобилем владеете");
  expect(html).toContain("Хочу в MAX-группу Ниваклуба");
  expect(html).toContain("200 рублей ежемесячно");
  expect(html).toContain("Найти меня по номеру телефона");
  expect(html).toContain("Пригласить в чат");
  expect(html).toContain("Согласен на обработку персональных данных");
  expect(html).toContain("type=" + '"checkbox"');
  expect(html).toContain("Вступить в Ниваклуб");
});

test("default submit sends JSON and returns the success message", async () => {
  let sentBody = "";
  const result = await submitJoinForm(values, async (_input, init) => {
    sentBody = String(init?.body);
    return Response.json({ ok: true, message: "Заявка отправлена" }, { status: 201 });
  });

  expect(JSON.parse(sentBody)).toEqual(values);
  expect(result).toEqual({ ok: true, message: "Заявка отправлена" });
});

test("default submit turns server and network failures into neutral messages", async () => {
  const serverFailure = await submitJoinForm(values, async () => (
    Response.json({ error: "private upstream details" }, { status: 500 })
  ));
  expect(serverFailure).toEqual({
    ok: false,
    message: "Не удалось отправить заявку. Попробуйте ещё раз.",
  });

  const networkFailure = await submitJoinForm(values, async () => {
    throw new Error("private network details");
  });
  expect(networkFailure).toEqual({
    ok: false,
    message: "Не удалось отправить заявку. Попробуйте ещё раз.",
  });
});

test("submission controller prevents a second submit while the first is pending", async () => {
  let release!: () => void;
  let calls = 0;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const controller = createJoinSubmissionController(async () => {
    calls += 1;
    await pending;
    return { ok: true, message: "Заявка отправлена" };
  });

  const first = controller.submit(values);
  expect(controller.isPending()).toBe(true);
  expect(await controller.submit(values)).toBeNull();
  expect(calls).toBe(1);
  release();
  expect(await first).toEqual({ ok: true, message: "Заявка отправлена" });
  expect(controller.isPending()).toBe(false);
});
