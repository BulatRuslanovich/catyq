import React from "react";
import type { DashboardModel } from "../dashboard";
import { fmt } from "../../dates";

type Model = Pick<
  DashboardModel,
  | "hidden"
  | "modal"
  | "today"
  | "rows"
  | "accounts"
  | "cats"
  | "close"
  | "tx"
  | "nav"
  | "listing"
  | "editPlan"
  | "visit"
  | "accountEdit"
  | "currentMonth"
  | "pastMonth"
  | "q"
  | "headline"
  | "partialNotice"
  | "controls"
  | "d"
  | "b"
  | "plan"
>;

export function CalculationDialogs({ model }: { model: Model }) {
  const {
    hidden,
    modal,
    today,
    rows,
    accounts,
    cats,
    close,
    tx,
    nav,
    listing,
    editPlan,
    visit,
    accountEdit,
    currentMonth,
    pastMonth,
    q,
    headline,
    partialNotice,
    controls,
    d,
    b,
    plan,
  } = model;
  const { open, cash, amount, line } = controls;
  return (
    <>
      {" "}
      {modal === "Как посчитано" && (
        <>
          <div className="calculation">
            <span>
              {pastMonth
                ? "Итог месяца"
                : currentMonth
                  ? "Осталось на сегодня"
                  : "В день по плану"}
            </span>
            <em>{headline}</em>
            <p>
              {pastMonth
                ? "Из поступлений вычли расходы за месяц."
                : q
                  ? (d.salary
                      ? "До зарплаты " + fmt(d.salary)
                      : "До конца месяца") +
                    " · " +
                    q.days +
                    " дн."
                  : "Сверьте счета для расчёта."}
            </p>
          </div>
          {partialNotice}
          {pastMonth ? (
            <>
              {line("Уже получено", d.received, () => {
                close();
                listing("Доход");
              })}
              {line("Потрачено", d.gross, () => {
                close();
                nav(1);
              })}
            </>
          ) : (
            <>
              {line("Всего на счетах", d.total, () => open("Счета"))}
              {accounts.map((a) =>
                line(a.name, cash(controls.balance(a.id)), () =>
                  accountEdit(a),
                ),
              )}
              {line("Резерв", d.reserve, () =>
                open("Сверка счетов", {
                  date: today,
                  reserve: amount(b.reserve),
                }),
              )}
              {line("Из него по целям", d.allocated, () => {
                close();
                nav(3);
              })}
              {d.unassigned < 0 && (
                <small>
                  По целям распределено на {cash(-d.unassigned)} больше, чем в
                  резерве.
                </small>
              )}
              {q && (
                <>
                  <small>Резерв не участвует в ежедневных расходах.</small>
                  {line("После резерва", q.after_reserve, () => open("Счета"))}
                  {line("Уже исключено на платежи", q.pending, () =>
                    editPlan(plan, "Бюджет"),
                  )}
                  {q.events
                    .filter((e) => e.amount < 0)
                    .map((e) =>
                      line(e.name + " · " + fmt(e.date), e.amount, () =>
                        visit(e.id, e.date),
                      ),
                    )}
                  {line("Доступно сейчас", q.available, () =>
                    open("Прогноз по дням"),
                  )}
                  {line("Ещё не поступило", q.expected, () =>
                    open("Прогноз по дням"),
                  )}
                  {q.events
                    .filter((e) => e.amount > 0)
                    .map((e) =>
                      line(e.name + " · " + fmt(e.date), e.amount, () =>
                        visit(e.id, e.date),
                      ),
                    )}
                  {d.salary && (
                    <small>
                      Следующая зарплата не входит в текущий бюджет.
                    </small>
                  )}
                  {line("Бюджет сейчас", q.balance, () =>
                    open("Прогноз по дням"),
                  )}
                  <h3>Сегодня</h3>
                  {line("Возвращаем траты дня в расчёт", q.spent, () => {
                    close();
                    nav(1);
                  })}
                  {line("На начало дня", q.opening, () =>
                    open("Прогноз по дням"),
                  )}
                  <p>
                    {cash(q.opening)} ÷ {q.days} дн. = {cash(q.guide)} в день.
                    Округляем вниз до копейки.
                  </p>
                  {!hidden && q.risk && (
                    <p>
                      При расходах по {cash(q.guide)} в день {fmt(q.risk.date)}{" "}
                      может не хватить {cash(q.risk.amount)}. Лимит учитывает
                      порядок платежей.
                    </p>
                  )}
                  {line("Дневной лимит", q.limit, () =>
                    open("Прогноз по дням"),
                  )}
                  {line("Потрачено сегодня", q.spent, () => {
                    close();
                    nav(1);
                  })}
                  {rows
                    .filter(
                      (t) =>
                        t.date === today &&
                        !t.from_reserve &&
                        ["expense", "refund"].includes(t.kind),
                    )
                    .map((t) => (
                      <React.Fragment key={t.id}>
                        {line(t.name, t.amount, () => tx(t))}
                      </React.Fragment>
                    ))}
                  {line("Осталось сегодня", q.remaining, () => {
                    close();
                    nav(1);
                  })}
                  {!hidden &&
                    q.over > 0 &&
                    line("Превышение", q.over, () => {
                      close();
                      nav(1);
                    })}
                  {line("Без поступлений в день", q.without_income, () =>
                    open("Прогноз по дням"),
                  )}
                  {q.tomorrow != null &&
                    line("Завтра, если больше не тратить", q.tomorrow, () =>
                      open("Прогноз по дням"),
                    )}
                  <small>
                    Неиспользованные сегодня деньги распределятся на оставшиеся
                    дни.
                  </small>
                </>
              )}
              <h3>Календарный месяц</h3>
              {line("В день до конца месяца", d.daily, () =>
                editPlan(plan, "Бюджет"),
              )}
              {line("До конца месяца", d.forecast, () =>
                open("Прогноз по дням"),
              )}
              {line("Лимиты до конца месяца", d.variable, () =>
                editPlan(plan, "Бюджет"),
              )}
              {cats.map((c) =>
                line(c.name, c.left, () => editPlan(plan, "Бюджет")),
              )}
              {line("Сверх плана", d.free, () => editPlan(plan, "Бюджет"))}
              <small>Траты по категориям уже входят в дневной ориентир.</small>
            </>
          )}
        </>
      )}
    </>
  );
}
