import {
  Banknote,
  CalendarDays,
  ChevronRight,
  CircleHelp,
  PiggyBank,
} from "lucide-react";
import type { Controls } from "./controls";
import type { Report } from "./schema";

export function BudgetLinks({
  d,
  controls,
}: {
  d: Report;
  controls: Controls;
}) {
  const { open, amount } = controls;
  return (
    <div className="budget-links">
      <button type="button" onClick={() => open("Как вести бюджет")}>
        <CircleHelp size={17} />
        Как вести бюджет
        <ChevronRight size={16} />
      </button>
      <div>
        <button
          type="button"
          onClick={() =>
            open("Мой резерв", {
              account: d.book.reserve_account || "",
              reserve: amount(d.reserve),
            })
          }
        >
          <PiggyBank />
          Резерв
        </button>
        <button
          type="button"
          onClick={() => open(d.salary ? "Моя зарплата" : "Ближайшая зарплата")}
        >
          <Banknote />
          Зарплата
        </button>
        <button type="button" onClick={() => open("Мои платежи")}>
          <CalendarDays />
          Платежи
        </button>
      </div>
    </div>
  );
}

export function Breakdown({ d, controls }: { d: Report; controls: Controls }) {
  const q = d.day_budget;
  const { cash, fmt, line } = controls;
  if (!q) return <p>Сначала укажите полный остаток хотя бы одного счёта.</p>;
  return (
    <div className="money-math">
      <strong>
        {d.salary ? "До зарплаты " + fmt(d.salary) : "До конца месяца"}
      </strong>
      {line("На всех известных счетах", d.total)}
      {line("Минус резерв", -(d.reserve || 0))}
      {line("Минус платежи по " + fmt(q.end), -q.pending)}
      {q.expected !== 0 &&
        line("Плюс поступления до этой даты", "+" + cash(q.expected))}
      {line("Остаток на " + q.days + " дн.", q.balance)}
      <p>
        {q.spent !== 0 && (
          <>
            К остатку прибавили сегодняшние повседневные траты, чтобы получить
            бюджет на начало дня.{" "}
          </>
        )}
        {cash(q.opening)} ÷ {q.days} = {cash(q.guide)} в день
        {q.opening < 0 ? " (денег не хватает)" : ""}.
        {q.limit < q.guide && (
          <>
            {" "}
            Снизили до {cash(q.limit)}, чтобы хватило на ближайшие платежи до
            поступлений.
          </>
        )}
      </p>
      {q.spent !== 0 && line("Из лимита уже потрачено", q.spent)}
      {line("Можно потратить сегодня", q.remaining)}
    </div>
  );
}
