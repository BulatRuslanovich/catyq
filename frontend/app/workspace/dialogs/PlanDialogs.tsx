import type { DashboardModel } from "../dashboard";

type Model = Pick<
  DashboardModel,
  | "modal"
  | "preview"
  | "planFields"
  | "resultLines"
  | "defaultDate"
  | "b"
  | "plan"
  | "controls"
  | "fields"
>;

export function PlanDialogs({ model }: { model: Model }) {
  const {
    modal,
    preview,
    planFields,
    resultLines,
    defaultDate,
    b,
    plan,
    controls,
    fields,
  } = model;
  const { open, amount, line } = controls;
  const { field, submit } = fields;
  return (
    <>
      {" "}
      {modal === "Бюджет" && (
        <>
          <p>
            Укажите ожидаемые выплаты по отдельности. Поля с нулевой суммой
            можно пропустить. Эти изменения касаются выбранного месяца.
          </p>
          {planFields(plan)}
          {preview && resultLines(preview)}
          {field("save_date", "Дата пополнения", "date")}
          {submit(preview ? "Сохранить" : "Проверить расчёт")}
        </>
      )}
      {modal === "Шаблон месяца" && (
        <>
          <p>Применяется к новым месяцам. Для дат повторяется день месяца.</p>
          <details>
            <summary>Настроить повторения</summary>
            {b.schedules.items.map((i) =>
              line(i.name, i.amount, () =>
                open("Повторение", {
                  ...i,
                  amount: amount(i.amount),
                  funded: amount(i.funded),
                  cover: amount(i.cover),
                  list: i.dates?.join(", "),
                  interval: i.interval || 1,
                  frequency: i.frequency || "monthly",
                }),
              ),
            )}
            {line("Новый платёж", "+", () =>
              open("Повторение", {
                kind: "bill",
                frequency: "monthly",
                interval: 1,
                date: defaultDate,
              }),
            )}
          </details>
          {planFields(b.schedules)}
          {submit("Сохранить")}
        </>
      )}
      {modal === "Категоризация" && (
        <>
          {field("category", "Категория", "text", true)}
          {submit("Применить")}
        </>
      )}
    </>
  );
}
