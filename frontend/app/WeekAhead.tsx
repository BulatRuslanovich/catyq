import { fmt } from "./dates";
import type { Item, Report } from "./schema";

type Props = {
  today: string;
  items: Item[];
  events: NonNullable<Report["day_budget"]>["events"];
  salary?: string | null;
  onChoose: (date: string) => void;
};

export function WeekAhead({ today, items, events, salary, onChoose }: Props) {
  const marked = new Set([
    salary,
    ...items.filter((i) => i.left).map((i) => i.date),
    ...events.map((e) => e.date),
  ]);
  const start = Date.parse(today);
  return (
    <div className="week-ahead" role="group" aria-label="Ближайшие семь дней">
      {Array.from({ length: 7 }, (_, i) => {
        const date = new Date(start + i * 86400000).toISOString().slice(0, 10);
        const weekday = fmt(date, { weekday: "short" });
        return (
          <button
            key={date}
            type="button"
            aria-current={i === 0 ? "date" : undefined}
            aria-label={
              weekday +
              " " +
              fmt(date) +
              (marked.has(date) ? ", есть события" : "")
            }
            title={"Открыть план на " + fmt(date)}
            onClick={() => onChoose(date)}
          >
            {weekday} <b>{Number(date.slice(8))}</b>
            {marked.has(date) && <i />}
          </button>
        );
      })}
    </div>
  );
}
