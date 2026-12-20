import { PaymentAlerts } from "../../Reminders";
import type { DashboardModel } from "../dashboard";

type Model = Pick<
  DashboardModel,
  | "mark"
  | "reminderMode"
  | "toggleReminders"
  | "modal"
  | "due"
  | "prefs"
  | "accountOptions"
  | "visit"
  | "controls"
  | "d"
  | "fields"
>;

export function PreferencesDialogs({ model }: { model: Model }) {
  const {
    reminderMode,
    toggleReminders,
    modal,
    due,
    prefs,
    accountOptions,
    visit,
    controls,
    d,
    fields,
  } = model;
  const { open, primary, line } = controls;
  const { f, put, field, select, submit } = fields;
  return (
    <>
      {" "}
      {modal === "Уведомления" && (
        <>
          <PaymentAlerts
            due={due}
            icon={model.mark + ".png"}
            controls={controls}
            visit={visit}
            enabled={reminderMode === "on"}
            toggle={toggleReminders}
          />
          {d.alerts.length ? (
            <ul className="alert-list">
              {d.alerts.map((v: string, i: number) => (
                <li key={i}>{v}</li>
              ))}
            </ul>
          ) : null}
          {line("Категории и уведомления", "", () =>
            open("Настройки бюджета", {
              ...prefs,
              freshness: d.freshness,
            }),
          )}
          {primary("Перейти к сверке", () => open("Сверка месяца"))}
        </>
      )}
      {modal === "Настройки бюджета" && (
        <>
          {select("favorite", "Основной счёт", {
            "": "По умолчанию",
            ...accountOptions,
          })}
          {field(
            "freshness",
            "Срок актуальности выписки в днях",
            "number",
            true,
          )}
          {field("extra", "Новые категории через запятую")}
          {Object.entries({
            warn: "Предупреждать о тратах",
            archived: "Архив категорий",
          }).map(([k, label]) => (
            <details key={k}>
              <summary>
                {label} ·{" "}
                {(k === "warn" ? (f.warn ?? []) : (f.archived ?? [])).length}
              </summary>
              {d.category_names.map((n: string) => (
                <label className="toggle" key={n}>
                  <input
                    type="checkbox"
                    checked={(k === "warn"
                      ? (f.warn ?? [])
                      : (f.archived ?? [])
                    ).includes(n)}
                    onChange={(e) =>
                      put(
                        k,
                        e.target.checked
                          ? [
                              ...(k === "warn"
                                ? (f.warn ?? [])
                                : (f.archived ?? [])),
                              n,
                            ]
                          : (k === "warn"
                              ? (f.warn ?? [])
                              : (f.archived ?? [])
                            ).filter((x: string) => x !== n),
                      )
                    }
                  />
                  {n}
                </label>
              ))}
            </details>
          ))}
          {submit("Сохранить")}
        </>
      )}
    </>
  );
}
