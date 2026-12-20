import type { Report, Plan, Item } from "./schema";
import type { Controls } from "./controls";

type Props = {
  calendar: { date: string }[];
  items: Item[];
  today: string;
  day: string;
  selectDay: (date: string) => void;
  offset: number;
  setDay: React.Dispatch<React.SetStateAction<string>>;
  hidden: boolean;
  d: Report;
  event: (i?: Partial<Item>) => void;
  defaultDate: string;
  routeLine: () => {
    name: string;
    category: string;
    amount: string;
    cover: string;
    date: string;
  };
  editPlan: (p: Plan, title: string) => void;
  plan: Plan;
  pending: Item[];
  fieldCalendar: () => React.ReactNode;
  item: (i: Item) => React.ReactNode;
  controls: Controls;
};

export function Planning({
  calendar,
  items,
  today,
  day,
  selectDay,
  offset,
  setDay,
  hidden,
  d,
  event,
  defaultDate,
  routeLine,
  editPlan,
  plan,
  pending,
  fieldCalendar,
  item,
  controls,
}: Props) {
  const { fmt, cash, artwork, primary, line, open } = controls;
  return (
    <div className="grid plan">
      <section className="dates">
        <div className="calendar">
          {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((x) => (
            <b key={x}>{x}</b>
          ))}
          {calendar.map(({ date }, i) => {
            const due = items.filter((x) => x.date === date && x.left);
            return (
              <button
                key={date}
                style={
                  i === 0
                    ? {
                        gridColumnStart:
                          ((new Date(date + "T12:00").getDay() + 6) % 7) + 1,
                      }
                    : undefined
                }
                className={date === today ? "today" : ""}
                aria-pressed={day === date}
                onClick={() => selectDay(day === date ? "" : date)}
              >
                {i + 1}
                <small>
                  {due.length
                    ? due
                        .map((x) => (x.kind === "income" ? "+" : "●"))
                        .slice(0, 3)
                        .join(" ")
                    : " "}
                </small>
              </button>
            );
          })}
        </div>
        <div className="week">
          {calendar.slice(offset, offset + 7).map((r) => (
            <button
              key={r.date}
              aria-pressed={(day || today) === r.date}
              onClick={() => setDay(day === r.date ? "" : r.date)}
            >
              {fmt(r.date, { weekday: "short" })}
              <b>{+r.date.slice(8)}</b>
              {items.some((i) => i.date === r.date) ? "•" : ""}
            </button>
          ))}
        </div>
        <div className="cover">
          <div>
            {!hidden && d.free < 0
              ? "По плану не хватает"
              : "Свободно сверх плана"}
            <em>{cash(Math.abs(d.free))}</em>
            <small>Цель накоплений · {cash(d.target)}</small>
          </div>
          {artwork(7)}
        </div>
      </section>
      <section className="plan-actions">
        <p>
          Здесь укажите будущие платежи. Чтобы отметить оплату, откройте её в
          плане и выберите «Записать оплату».
        </p>
        {today.startsWith(d.month) && !plan.closed && (
          <>
            {line("Обязательный платёж", "Добавить", () =>
              open("Новый платёж", { date: today }),
            )}
            {line("Зарплата", d.salary ? fmt(d.salary) : "Указать", () =>
              open(d.salary ? "Моя зарплата" : "Ближайшая зарплата"),
            )}
          </>
        )}
        {primary("Добавить событие", () => event({ date: day || defaultDate }))}
        <div>
          {line("Запланировать поездку", "", () =>
            event({
              name: "Поездка в Челны",
              date: day || defaultDate,
            }),
          )}
          {line("Маршрут на несколько дней", "", () =>
            open("Маршрут", { lines: [routeLine(), routeLine()] }),
          )}
          {line("В день до конца месяца", d.daily, () => open("Как посчитано"))}
          {d.salary &&
            line(
              "Зарплата · " + fmt(d.salary),
              d.day_budget == null
                ? "Нет данных"
                : cash(d.day_budget.limit) + " в день",
              () => open("Прогноз по дням"),
            )}
          {line("Изменить бюджет", "", () => editPlan(plan, "Бюджет"))}
          {line("Прогноз по дням", "", () => open("Прогноз по дням"))}

          {line("Сверка месяца", plan.closed ? "Закрыт" : "Открыт", () =>
            open("Сверка месяца"),
          )}
        </div>
      </section>
      <section className="agenda">
        <h2>
          {day ? fmt(day) : "Предстоит"}
          {day && <button onClick={() => selectDay("")}>Весь месяц</button>}
        </h2>
        {!pending.some((i) => i.date && (!day || i.date === day)) && (
          <small>На эти даты нет платежей</small>
        )}
        <div className="mobile">{fieldCalendar()}</div>
        {pending.filter((i) => i.date && (!day || i.date === day)).map(item)}
        {pending.some((i) => !i.date) && <h2>Без даты</h2>}
        {pending.filter((i) => !i.date).map(item)}
        {items.some((i) => i.kind === "income" && (i.amount || i.fact)) && (
          <h2>Поступления</h2>
        )}
        {items
          .filter((i) => i.kind === "income" && (i.amount || i.fact))
          .map(item)}
        {items.some(
          (i) => !i.left && i.kind !== "income" && (i.amount || i.fact),
        ) && <h2>Завершено</h2>}
        {items
          .filter((i) => !i.left && i.kind !== "income" && (i.amount || i.fact))
          .map(item)}
      </section>
    </div>
  );
}
