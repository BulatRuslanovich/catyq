import { BannerAmount } from "./BannerAmount";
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
  const due = pending.filter((i) => i.date && (!day || i.date === day));
  const undated = day ? [] : pending.filter((i) => !i.date);
  const scheduled = items.filter(
    (i) => (!day || i.date === day) && (i.amount || i.fact),
  );
  const income = scheduled.filter((i) => i.kind === "income");
  const completed = scheduled.filter((i) => !i.left && i.kind !== "income");
  return (
    <div className="grid plan">
      <section className="dates">
        <h2 className="desktop">Календарь</h2>
        <div className="calendar">
          {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((x) => (
            <b key={x}>{x}</b>
          ))}
          {calendar.map(({ date }, i) => {
            const marked = items.filter((x) => x.date === date && x.left);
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
                aria-label={fmt(date) + (marked.length ? ", есть события" : "")}
                className={date === today ? "today" : ""}
                aria-pressed={day === date}
                onClick={() => selectDay(day === date ? "" : date)}
              >
                {i + 1}
                <small>
                  {marked.length
                    ? marked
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
              aria-current={today === r.date ? "date" : undefined}
              aria-pressed={day === r.date}
              onClick={() => setDay(day === r.date ? "" : r.date)}
            >
              {fmt(r.date, { weekday: "short" })}
              <b>{+r.date.slice(8)}</b>
              {items.some((i) => i.date === r.date && i.left) && <i />}
            </button>
          ))}
        </div>
        <div className="cover">
          <div>
            {!hidden && d.free < 0
              ? "По плану не хватает"
              : "Свободно сверх плана"}
            <BannerAmount>{cash(Math.abs(d.free))}</BannerAmount>
            <small>Цель накоплений · {cash(d.target)}</small>
          </div>
          {artwork(7)}
        </div>
      </section>
      <section className="plan-actions">
        <h2>Планирование</h2>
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
        <label className="date-filter">Перейти к дате{fieldCalendar()}</label>
        {!due.length &&
          !income.length &&
          !completed.length &&
          !undated.length && (
            <p className="input-tip">
              {day ? "На этот день событий нет" : "На этот месяц событий нет"}
            </p>
          )}
        {due.map(item)}
        {due.length > 0 && (
          <p className="input-tip">
            Откройте платёж и выберите «Записать оплату», когда оплатите его.
          </p>
        )}
        {undated.length > 0 && <h2>Без даты</h2>}
        {undated.map(item)}
        {income.length > 0 && <h2>Поступления</h2>}
        {income.map(item)}
        {completed.length > 0 && <h2>Завершено</h2>}
        {completed.map(item)}
      </section>
    </div>
  );
}
