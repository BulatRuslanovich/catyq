import React from "react";
import type { Preview } from "../models";
import { cents } from "../money";
import type { Plan } from "../schema";
import type { ScreenState } from "./controls";
import { fmt } from "../dates";

export function planEditor(
  model: ScreenState,
  d: NonNullable<ScreenState["data"]>,
) {
  const { f, today, amount, input, field, toggle, line } = model;

  const planFields = (p: Plan) => (
    <>
      {p.items.map((i) => (
        <React.Fragment key={i.id}>
          <div className="pair plan-entry">
            {field(i.id, i.name + " ₽", "text", false, amount(i.amount))}
            {field("date" + i.id, "Дата", "date")}
          </div>
          {d.setup &&
            toggle(
              "done." + i.id,
              i.kind === "income"
                ? "Уже входит в остаток"
                : "Уже оплачено до начала учёта",
            )}
        </React.Fragment>
      ))}
      {p.items.some((i) => i.id === "salary") &&
        !p.items.some((i) => i.id === "advance") && (
          <details>
            <summary>Разделить зарплату</summary>
            {field("advanceAmount", "Аванс из зарплаты ₽")}
            {field("advanceDate", "Дата аванса", "date")}
          </details>
        )}
      <h3>
        {d.setup && (f.start || today).slice(8) !== "01"
          ? "Остатки лимитов до конца месяца"
          : "Лимиты"}
      </h3>
      <div className="fields">
        {Object.keys(p.limits).map((k) =>
          field(k, k + " ₽", "text", false, amount(p.limits[k])),
        )}
        {field("target", "Накопления ₽", "text", false, amount(p.target))}
      </div>
      {d.setup && (f.start || today).slice(8) !== "01" && (
        <details>
          <summary>Лимиты на полные месяцы</summary>
          <p>Если оставить пустыми, повторятся суммы первого месяца.</p>
          {Object.keys(p.limits).map((k) =>
            field("full." + k, k + " на месяц ₽"),
          )}
        </details>
      )}
    </>
  );

  const makePlan = (p: Plan) => ({
    ...p,
    items: p.items.flatMap((i) => {
      const advance = i.id === "salary" ? cents(f.advanceAmount) : 0;
      const total = cents(input(f, i.id) ?? amount(i.amount));
      if (advance < 0 || advance > total)
        throw Error("Аванс превышает зарплату");
      return [
        {
          ...i,
          date: (f["date" + i.id] ?? i.date) || null,
          amount: total - advance,
        },
        ...(advance
          ? [
              {
                id: "advance",
                kind: "income",
                name: "Аванс",
                date: f.advanceDate || null,
                amount: advance,
              },
            ]
          : []),
      ];
    }),
    limits: Object.fromEntries(
      Object.keys(p.limits).map((k) => [
        k,
        cents(input(f, k) ?? amount(p.limits[k])),
      ]),
    ),
    target: cents(f.target ?? amount(p.target)),
  });

  const resultLines = (v: Preview) => (
    <div className="result" aria-live="polite">
      {v.day_budget ? (
        <>
          {line("Доступно сейчас", v.day_budget.available)}
          {line("Ожидается", v.day_budget.expected)}
          {line(
            v.salary ? "До зарплаты " + fmt(v.salary) : "До конца месяца",
            v.day_budget.days + " дн.",
          )}
          {line("Лимит дня", v.day_budget.limit)}
          {line("Осталось сегодня", v.day_budget.remaining)}
          {line("Останется с резервом", v.day_budget.projected)}
          {v.day_budget.events.map((e) =>
            line(e.name + " · " + fmt(e.date), e.amount),
          )}
        </>
      ) : (
        <p>Укажите хотя бы один остаток.</p>
      )}
      {line("До конца месяца", v.forecast)}
      {line("В день до конца месяца", v.daily)}
      {line("Лимиты до конца месяца", v.variable)}
      {line("Сверх плана", v.free)}
    </div>
  );

  return { planFields, makePlan, resultLines };
}

export type BudgetState = ScreenState & ReturnType<typeof planEditor>;
