import type { DashboardModel } from "../dashboard";
import { fmt, monthName } from "../../dates";

type Model = Pick<
  DashboardModel,
  | "modal"
  | "preview"
  | "show"
  | "previewData"
  | "action"
  | "write"
  | "accountOptions"
  | "routeLine"
  | "b"
  | "controls"
  | "fields"
>;

export function ScheduleDialogs({ model }: { model: Model }) {
  const {
    modal,
    preview,
    show,
    previewData,
    action,
    write,
    accountOptions,
    routeLine,
    b,
    controls,
    fields,
  } = model;
  const { open, cash, primary, line } = controls;
  const { f, put, field, select, toggle, submit } = fields;
  return (
    <>
      {" "}
      {modal === "Повторение" && (
        <>
          {field("name", "Название", "text", true)}
          {field("merchant", "Описание для сверки")}
          <div className="fields">
            {select("kind", "Тип", {
              bill: "Платёж",
              income: "Доход",
              event: "Событие",
            })}
            {field("amount", "Сумма ₽", "text", true)}
          </div>
          {field("date", "Первая дата", "date")}
          <div className="pair">
            {field("interval", "Интервал", "number")}
            {select("frequency", "Повторять", {
              monthly: "Месяц",
              weekly: "Неделя",
              daily: "День",
            })}
          </div>
          <div className="pair">
            {field("start", "С месяца", "month")}
            {field("end", "По месяц", "month")}
          </div>
          {field(
            "list",
            "Или свои даты через запятую",
            "text",
            false,
            "2027-01-03, 2027-02-05",
          )}
          {submit("Сохранить для новых месяцев")}
        </>
      )}
      {modal === "Маршрут" && (
        <>
          <div className="stages">
            {(f.lines ?? []).map((l, i: number) => (
              <div key={i}>
                <h3>Этап {i + 1}</h3>
                {Object.entries({
                  date: "Дата",
                  name: "Описание",
                  category: "Категория",
                  amount: "Стоимость ₽",
                  cover: "Из лимита ₽",
                }).map(([k, v]) => (
                  <label key={k}>
                    {v}
                    <input
                      type={k === "date" ? "date" : "text"}
                      list={k === "category" ? "categories" : undefined}
                      value={l[k as keyof typeof l]}
                      required
                      onChange={(e) => {
                        show(undefined);
                        put(
                          "lines",
                          (f.lines ?? []).map((r, j: number) =>
                            j === i ? { ...r, [k]: e.target.value } : r,
                          ),
                        );
                      }}
                    />
                  </label>
                ))}
                {(f.lines ?? []).length > 1 &&
                  line("Убрать этап", "", () => {
                    show(undefined);
                    put(
                      "lines",
                      (f.lines ?? []).filter((_, j: number) => i !== j),
                    );
                  })}
              </div>
            ))}
          </div>
          {line("Добавить этап", "+", () => {
            show(undefined);
            put("lines", [...(f.lines ?? []), routeLine()]);
          })}
          {preview?.months?.map((x) =>
            line(monthName(x.month), cash(x.before) + " → " + cash(x.after)),
          )}
          {submit(preview ? "Сохранить маршрут" : "Рассчитать остаток")}
        </>
      )}
      {modal === "Правила" && (
        <>
          {b.rules.map((r) =>
            line((r.disabled ? "Отключено · " : "") + r.name, r.category, () =>
              open("Правила", r),
            ),
          )}
          {b.rules.length > 0 &&
            line("Проверить историю", "", () =>
              action(() => previewData("rules/preview", {})),
            )}
          {preview?.changes &&
            (preview.changes.length ? (
              <>
                {preview.changes
                  .filter((r) => "category" in r)
                  .map((r) =>
                    line(
                      r.name + " · " + fmt(r.date),
                      r.before + " → " + r.category,
                    ),
                  )}
                {primary("Применить изменения", () =>
                  action(() =>
                    write("rules/apply", {
                      ids: preview.changes
                        ?.filter((r) => "category" in r)
                        .map((r) => r.id),
                    }),
                  ),
                )}
              </>
            ) : (
              <p>Нет изменений для открытых месяцев</p>
            ))}
          {field("name", "Описание содержит", "text", true)}
          {field("category", "Категория", "text", true)}
          {select("account", "Счёт", { "": "Все", ...accountOptions })}
          {field("priority", "Приоритет (сначала меньший)", "number")}
          {toggle("exact", "Точное совпадение")}
          {toggle("disabled", "Отключить правило")}
          {f.id && line("Новое правило", "", () => open("Правила"))}
          {submit(f.id ? "Сохранить" : "Добавить правило")}
        </>
      )}
    </>
  );
}
