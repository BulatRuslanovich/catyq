import { paymentIcon } from "../categoryIcon";
import { Landscape, weather } from "../Landscape";
import { ArrowDownLeft, Check, Route } from "lucide-react";
import type { Item } from "../schema";
import type { Actions } from "./actions";
import { types } from "./labels";
import { fmt, monthName } from "../dates";
import type { BudgetState } from "./planEditor";

export function dashboard(model: BudgetState & Actions) {
  const {
    style,
    setStyle,
    bank,
    range,
    f,
    search,
    day,
    weekAnchor,
    selectDay,
    m,
    today,
    rows,
    items,
    scope,
    form,
    put,
    open,
    cash,
    amount,
    acc,
    field,
    select,
    toggle,
    buttons,
    primary,
    submit,
    line,
    artwork,
    row,
    defaultDate,
    card,
    tx,
    event,
    listing,
    calc,
    editPlan,
  } = model;
  const { d, b, plan } = model;

  const missingIncome = (i: Item) =>
    i.kind === "income" &&
    i.overdue &&
    !["closed", "cancelled", "draft"].includes(i.status ?? "");

  const recordItem = (i: Item) =>
    tx({
      name: i.name,
      date: defaultDate,
      kind: i.kind === "income" ? "income" : "expense",
      amount:
        i.kind === "income"
          ? (items.find((x) => x.id === i.id)?.amount || 0) - i.fact
          : -i.left,
      item: i.id,
      category: i.category || i.name,
      account: i.account || card,
    });

  const item = (i: Item) =>
    row(
      i.id,
      !i.left && !missingIncome(i)
        ? Check
        : i.kind === "income"
          ? ArrowDownLeft
          : i.route
            ? Route
            : paymentIcon(i.id, i.name),
      i.name,
      fmt(i.date) +
        (missingIncome(i)
          ? " · не подтверждено"
          : i.fact
            ? " · оплачено " + cash(i.fact)
            : i.status === "included"
              ? " · учтено в остатке"
              : i.status === "cancelled"
                ? " · отменено"
                : i.status === "draft"
                  ? " · черновик"
                  : ""),
      missingIncome(i) ? i.amount - i.fact : i.left || i.fact || i.amount,
      () => event(i),
      undefined,
      missingIncome(i) || (i.overdue && !!i.left),
    );

  const currentItem = items.find((i) => i.id === f.id);
  const pending = items.filter((i) => i.left && i.kind !== "income");
  const savings = (
    <>
      <h2>Накопления</h2>
      {line("Цель месяца", d.target, () => editPlan(plan, "Бюджет"))}
      {line("Чистые переводы", d.saved, () => listing("Перевод"))}
      {line("В резерве", d.reserve, calc)}
      {line("Накоплено ранее", d.previous_capital)}
    </>
  );
  const styleSwitch = (
    <div className="style-choice" role="group" aria-label="Стиль приложения">
      <button
        type="button"
        aria-pressed={style === "classic"}
        onClick={() => setStyle("classic")}
      >
        <Landscape {...weather(today, d.hour)} mood={0} />
        Классика
      </button>
      <button
        type="button"
        aria-pressed={style === "manga"}
        onClick={() => setStyle("manga")}
      >
        <img src="/m0.webp" alt="" />
        Манга
      </button>
    </div>
  );
  const calendar = Array.from(
    { length: new Date(+m.slice(0, 4), +m.slice(5), 0).getDate() },
    (_, k) => ({ date: m + "-" + String(k + 1).padStart(2, "0") }),
  );
  const dayRows = d.flow,
    offset = Math.max(
      0,
      Math.min(
        calendar.length - 7,
        calendar.findIndex((x) => x.date >= (weekAnchor || today)) - 1,
      ),
    );

  const fieldCalendar = () => (
    <input
      type="date"
      aria-label="День плана"
      min={m + "-01"}
      max={calendar.at(-1)?.date}
      value={day}
      onChange={(e) => selectDay(e.target.value)}
    />
  );

  const currentMonth = today.startsWith(m);
  const pastMonth = m < today.slice(0, 7);
  const q = d.day_budget;
  const headline = cash(pastMonth ? d.result : q?.remaining);
  const partialNotice = (d.partial_month || b.partial) && (
    <p className="partial">
      {b.partial ? "Учтён только основной счёт. " : ""}Неполный месяц. В отчёте
      только записанные операции.
    </p>
  );
  const filtered = rows
    .filter((t) => !bank || t.account === bank)
    .filter((t) =>
      scope === "budget"
        ? t.kind !== "transfer"
        : scope === "review"
          ? t.kind === "unknown" || t.category === "Без категории"
          : true,
    )
    .filter((t) =>
      [
        t.name,
        t.category,
        t.note,
        t.date,
        types[t.kind],
        acc(t.account),
        items.find((i) => i.id === t.item)?.name,
        amount(Math.abs(t.amount)),
        ...(t.parts || []).map((a) => a.category),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
  const timeline = d.projection.slice(0, Number(range) + 1),
    peak = Math.max(1, ...timeline),
    base = Math.min(0, ...timeline);
  const points = timeline.map((n, i) => [
    10 + (340 * i) / Number(range),
    120 - (105 * (n - base)) / (peak - base),
  ]);
  // Closed months have a frozen set of balances, while the account list is live.
  const balances = new Map(d.balances.map((a) => [a.id, a.balance]));
  const controls = {
    balance: (id: string) => balances.get(id),
    cash,
    fmt,
    monthName,
    line,
    open,
    row,
    primary,
    buttons,
    artwork,
    acc,
    amount,
  };
  const fields = { f, form, put, select, field, toggle, submit };
  return {
    ...model,
    missingIncome,
    recordItem,
    item,
    currentItem,
    pending,
    savings,
    styleSwitch,
    calendar,
    dayRows,
    offset,
    fieldCalendar,
    currentMonth,
    pastMonth,
    q,
    headline,
    partialNotice,
    filtered,
    timeline,
    points,
    controls,
    fields,
  };
}

export type DashboardModel = ReturnType<typeof dashboard>;
