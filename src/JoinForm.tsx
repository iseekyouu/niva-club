import { JoinSteps } from "./ClubContent";
import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { MEETING_COUNTS, type MeetingCount } from "./join";

export interface JoinFormValues {
  submissionId: string;
  fullName: string;
  contact: string;
  district: string;
  birthDate: string;
  meetingCount: MeetingCount;
  vehicle: string;
  wantsMaxGroup: boolean;
  consent: boolean;
  website: string;
}

export interface JoinSubmitResult {
  ok: boolean;
  message: string;
}

export type JoinSubmit = (values: JoinFormValues) => Promise<JoinSubmitResult>;
export type JoinFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export interface JoinFormProps {
  submit?: JoinSubmit;
}

function createInitialValues(): JoinFormValues {
  return {
    submissionId: crypto.randomUUID(),
    fullName: "",
    contact: "",
    district: "",
    birthDate: "",
    meetingCount: "ни разу",
    vehicle: "",
    wantsMaxGroup: false,
    consent: false,
    website: "",
  };
}

const GENERIC_FAILURE = "Не удалось отправить заявку. Попробуйте ещё раз.";
const SAFE_FAILURE_MESSAGES = new Set([
  "Проверьте данные анкеты",
  "Сервис временно недоступен. Попробуйте позже.",
  "Слишком много попыток. Попробуйте позже.",
]);

export async function submitJoinForm(
  values: JoinFormValues,
  fetchImpl: JoinFetch = globalThis.fetch,
): Promise<JoinSubmitResult> {
  try {
    const response = await fetchImpl("/api/join", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const body = await response.json() as { ok?: unknown; message?: unknown };

    if (response.ok && body.ok === true) {
      return { ok: true, message: "Заявка отправлена" };
    }
    if (typeof body.message === "string" && SAFE_FAILURE_MESSAGES.has(body.message)) {
      return { ok: false, message: body.message };
    }
    return { ok: false, message: GENERIC_FAILURE };
  } catch {
    return { ok: false, message: GENERIC_FAILURE };
  }
}

export function createJoinSubmissionController(submit: JoinSubmit) {
  let pending = false;

  return {
    isPending: () => pending,
    async submit(values: JoinFormValues): Promise<JoinSubmitResult | null> {
      if (pending) return null;
      pending = true;
      try {
        return await submit(values);
      } finally {
        pending = false;
      }
    },
  };
}

export function JoinForm({ submit = submitJoinForm }: JoinFormProps) {
  const [values, setValues] = useState<JoinFormValues>(createInitialValues);
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [message, setMessage] = useState("");
  const controller = useMemo(() => createJoinSubmissionController(submit), [submit]);

  function update<K extends keyof JoinFormValues>(field: K, value: JoinFormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controller.isPending()) return;

    setStatus("submitting");
    setMessage("Отправляем заявку…");
    const result = await controller.submit(values);
    if (!result) return;

    setMessage(result.message);
    if (result.ok) {
      setStatus("success");
      setValues(createInitialValues());
    } else {
      setStatus("error");
    }
  }

  return (
    <section className="join" id="join" aria-labelledby="join-title">
      <div className="join__intro">
        <p className="eyebrow">Стать частью клуба</p>
        <h2 id="join-title">Вступить в Ниваклуб</h2>
        <JoinSteps />
      </div>

      <form className="join-form" onSubmit={handleSubmit}>
        <div className="form-field form-field--wide">
          <label htmlFor="fullName">Фамилия и имя</label>
          <input id="fullName" name="fullName" value={values.fullName} onChange={(event) => update("fullName", event.target.value)} maxLength={120} autoComplete="name" required />
        </div>

        <div className="form-field">
          <label htmlFor="contact">Как с вами связаться</label>
          <input id="contact" name="contact" value={values.contact} onChange={(event) => update("contact", event.target.value)} maxLength={120} autoComplete="tel" placeholder="Телефон или мессенджер" required />
        </div>

        <div className="form-field">
          <label htmlFor="district">Район проживания</label>
          <input id="district" name="district" value={values.district} onChange={(event) => update("district", event.target.value)} maxLength={120} placeholder="Район, город или посёлок" required />
        </div>

        <div className="form-field">
          <label htmlFor="birthDate">Дата рождения</label>
          <input id="birthDate" name="birthDate" type="date" value={values.birthDate} onChange={(event) => update("birthDate", event.target.value)} required />
        </div>

        <div className="form-field">
          <label htmlFor="meetingCount">Сколько раз были на встречах</label>
          <select id="meetingCount" name="meetingCount" value={values.meetingCount} onChange={(event) => update("meetingCount", event.target.value as MeetingCount)} required>
            {MEETING_COUNTS.map((count) => <option key={count} value={count}>{count}</option>)}
          </select>
        </div>

        <div className="form-field form-field--wide">
          <label htmlFor="vehicle">Каким автомобилем владеете</label>
          <input id="vehicle" name="vehicle" value={values.vehicle} onChange={(event) => update("vehicle", event.target.value)} maxLength={120} placeholder="Марка и модель" required />
        </div>

        <div className="max-group form-field--wide">
          <label className="check-field">
            <input name="wantsMaxGroup" type="checkbox" checked={values.wantsMaxGroup} onChange={(event) => update("wantsMaxGroup", event.target.checked)} />
            <span>Хочу в MAX-группу Ниваклуба <small>платная подписка — 200 рублей ежемесячно</small></span>
          </label>
          <p className="field-note" hidden={!values.wantsMaxGroup}>
            Чтобы мы могли добавить вас в чат, в настройках безопасности MAX установите
            «Найти меня по номеру телефона» — «могут все» и «Пригласить в чат» — «могут все».
          </p>
        </div>

        <label className="check-field form-field--wide">
          <input name="consent" type="checkbox" checked={values.consent} onChange={(event) => update("consent", event.target.checked)} required />
          <span>Согласен на обработку персональных данных в соответствии с <a href="/privacy" target="_blank" rel="noreferrer">политикой</a></span>
        </label>

        <div className="form-trap" aria-hidden="true">
          <label htmlFor="website">Ваш сайт</label>
          <input id="website" name="website" value={values.website} onChange={(event) => update("website", event.target.value)} autoComplete="off" tabIndex={-1} />
        </div>

        <div className="form-actions form-field--wide">
          <button type="submit" disabled={status === "submitting"}>
            {status === "submitting" ? "Отправляем…" : "Вступить в Ниваклуб"}
          </button>
          <p className={`form-status form-status--${status}`} role="status" aria-live="polite">{message}</p>
        </div>
      </form>
    </section>
  );
}
