import { LoanForm } from "../../LoanForm";
import type { DashboardModel } from "../dashboard";
import { monthName } from "../../dates";

type Model = Pick<
  DashboardModel,
  "modal" | "today" | "accountOptions" | "d" | "b" | "controls" | "fields"
>;

export function CapitalDialogs({ model }: { model: Model }) {
  const { modal, today, accountOptions, d, b, controls, fields } = model;
  const { open, cash, amount, line } = controls;
  const { f, field, select, submit } = fields;
  return (
    <>
      {" "}
      {modal === "Счёт" && (
        <>
          {f.id &&
            line("Сверить остатки", "", () =>
              open("Сверка счетов", {
                date: today,
                reserve: amount(b.reserve),
              }),
            )}
          {field("name", "Название", "text", true)}
          {select("kind", "Тип", {
            card: "Карта",
            saving: "Накопительный",
            cash: "Наличные",
          })}
          <div className="fields">
            {field("date", "Начало", "date", true)}
            {field(
              "opening",
              f.current_balance && f.date === today
                ? "Полный остаток сегодня ₽"
                : "Начальный остаток ₽",
            )}
          </div>
          {line(
            "Разница последней сверки",
            cash(d.balances.find((a) => a.id === f.id)?.difference),
          )}
          {submit("Сохранить")}
        </>
      )}
      {modal === "Цель" && (
        <>
          {field("name", "Название", "text", true)}
          <div className="fields">
            {field(
              "amount",
              f.name?.trim().toLowerCase() === "на кредит"
                ? "Сумма досрочного взноса ₽"
                : "Стоимость ₽",
              "text",
              true,
            )}
            {field("allocated", "Выделено за всё время ₽")}
            {field("start", "Начало", "month")}
            {field("deadline", "Срок", "date")}
            {field("priority", "Приоритет", "number")}
            {select("account", "Счёт", {
              "": "Любой",
              ...accountOptions,
            })}
          </div>
          {submit("Сохранить")}
        </>
      )}
      {modal === "Автокредит" && (
        <LoanForm fields={fields} controls={controls} d={d} />
      )}
      {modal === "Прогноз капитала" && (
        <>
          {[3, 6, 12].map((k) => line("Через " + k + " мес.", d.projection[k]))}
          {line("Ранее накоплено", d.previous_capital)}
          <div className="timeline">
            {d.timeline.map((r, i: number) => (
              <div className="history" key={r.month}>
                <b>
                  {monthName(r.month)} {r.final_loan ? "· последний взнос" : ""}
                </b>
                <small>
                  Пополнение {cash(r.deposit)} · покупки {cash(r.purchases)} ·
                  итог {cash(d.projection[i + 1])}
                </small>
              </div>
            ))}
          </div>
          {!b.loan_end && (
            <>
              <p>Оценка на год при увеличении цели до 60 000 ₽ после кредита</p>
              {line("Ещё два взноса", d.two[12])}
              {line("Ещё три взноса", d.three[12])}
            </>
          )}
        </>
      )}
    </>
  );
}
