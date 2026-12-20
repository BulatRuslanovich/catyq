import { ShieldCheck } from "lucide-react";
import type { Report, Goal } from "./schema";
import type { Controls } from "./controls";

type Props = {
  d: Report;
  range: string;
  setRange: React.Dispatch<React.SetStateAction<string>>;
  hidden: boolean;
  points: number[][];
  timeline: number[];
  b: Report["book"];
  goal: (g?: Partial<Goal>) => void;
  savings: React.ReactNode;
  controls: Controls;
};

export function Goals({
  d,
  range,
  setRange,
  hidden,
  points,
  timeline,
  b,
  goal,
  savings,
  controls,
}: Props) {
  const { cash, artwork, buttons, fmt, line, open, amount, row, primary } =
    controls;
  return (
    <div className="grid">
      <section>
        <div className="cover">
          <div>
            Всего накоплено<em>{cash(d.capital)}</em>
            <small>Через полгода · {cash(d.projection[6])}</small>
          </div>
          {artwork(5)}
        </div>
        {buttons(
          { "3": "3 мес.", "6": "6 мес.", "12": "Год" },
          range,
          setRange,
        )}
        {!hidden && (
          <svg
            className="chart"
            viewBox="0 0 360 148"
            role="img"
            aria-label="Прогноз накоплений"
          >
            {[20, 55, 90, 120].map((y) => (
              <path
                key={y}
                d={"M10 " + y + "h340"}
                stroke="currentColor"
                opacity=".25"
                strokeDasharray="4"
              />
            ))}
            <polygon
              points={
                "10,120 " +
                points.map((p) => p.join(",")).join(" ") +
                " 350,120"
              }
              fill="currentColor"
              opacity=".12"
            />
            <polyline
              points={points.map((p) => p.join(",")).join(" ")}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
            />
            {points.map(([x, y], i) => (
              <g key={i}>
                <circle
                  cx={x}
                  cy={y}
                  r={4}
                  fill="var(--bg)"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <title>{cash(timeline[i])}</title>
                </circle>
                {(Number(range) < 12 || i % 2 === 0) && (
                  <text
                    x={x}
                    y="140"
                    fontSize="10"
                    textAnchor={
                      i === 0
                        ? "start"
                        : i === timeline.length - 1
                          ? "end"
                          : "middle"
                    }
                    fill="currentColor"
                  >
                    {i === 0
                      ? "Сейчас"
                      : fmt(d.timeline[i - 1].month + "-01", {
                          month: "short",
                        }).slice(0, 3)}
                  </text>
                )}
              </g>
            ))}
          </svg>
        )}
        {line("Прогноз на год", d.projection[12], () =>
          open("Прогноз капитала"),
        )}
        {line("Автокредит", b.loan_end || "Указать график", () =>
          open("Автокредит", {
            ...b,
            reserve: amount(b.reserve),
            payments: b.loan_payments.map((p) => ({
              ...p,
              amount: amount(p.amount),
            })),
            debt: amount(b.debt),
            last_payment: amount(b.last_payment),
          }),
        )}
      </section>
      <section>
        <h2>Мои цели</h2>
        {d.goals.map((g) =>
          row(
            g.id,
            ShieldCheck,
            g.name,
            g.amount ? "Из " + cash(g.amount) : "Часть резерва",
            g.balance,
            () => goal(g),
            g.amount ? g.balance / g.amount : undefined,
          ),
        )}
        {d.server_date.startsWith(d.month) &&
          !d.plan.closed &&
          line("Мой резерв", d.reserve, () =>
            open("Мой резерв", {
              account: b.reserve_account || "",
              reserve: amount(b.reserve),
            }),
          )}
        {line("Сверить счета", d.total, () =>
          open("Сверка счетов", {
            date: d.server_date,
            reserve: amount(b.reserve),
          }),
        )}
        {line("По целям", d.allocated)}
        {d.unassigned < 0 &&
          line("Сверить разницу", d.unassigned, () =>
            open("Сверка счетов", {
              date: d.server_date,
              reserve: amount(b.reserve),
            }),
          )}
        {primary("Добавить цель", () => goal())}
        {savings}
      </section>
    </div>
  );
}
