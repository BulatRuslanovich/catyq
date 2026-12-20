import { BannerAmount } from "./BannerAmount";
import { useState } from "react";
import { ChevronRight, ShieldCheck } from "lucide-react";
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
  const { cash, artwork, buttons, fmt, line, open, amount, primary } = controls;
  const [selected, select] = useState<number>();
  const last = timeline.length - 1;
  const index = Math.min(selected ?? last, last);
  const period = (i: number) =>
    i > 0 && d.timeline[i - 1]
      ? controls.monthName(d.timeline[i - 1].month)
      : "Сейчас";
  return (
    <div className="grid goals">
      <section>
        <div className="cover">
          <div>
            Всего накоплено<BannerAmount>{cash(d.capital)}</BannerAmount>
            <small>На накопительных счетах</small>
          </div>
          {artwork(5)}
        </div>
        <h2>Прогноз накоплений</h2>
        {buttons(
          { "3": "3 мес.", "6": "6 мес.", "12": "Год" },
          range,
          (value) => {
            select(undefined);
            setRange(value);
          },
        )}
        {!hidden && last >= 0 && (
          <div className="projection">
            <div className="projection-value">
              <span>{period(index)}</span>
              <b>{cash(timeline[index])}</b>
            </div>
            <div className="projection-plot">
              <svg
                className="chart"
                viewBox="0 0 360 148"
                role="img"
                aria-label="Прогноз накоплений"
              >
                <defs>
                  <linearGradient id="capital-fill" x2="0" y2="1">
                    <stop stopColor="currentColor" stopOpacity=".23" />
                    <stop
                      offset="1"
                      stopColor="currentColor"
                      stopOpacity=".01"
                    />
                  </linearGradient>
                  <pattern
                    id="capital-ink"
                    patternUnits="userSpaceOnUse"
                    width="4"
                    height="4"
                  >
                    <circle cx="2" cy="2" fill="currentColor" r=".85" />
                  </pattern>
                </defs>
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
                  className="projection-area"
                  fill="url(#capital-fill)"
                />
                <polyline
                  points={points.map((p) => p.join(",")).join(" ")}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                />
                {points.map(([x, y], i) => (
                  <g key={i}>
                    {index === i && (
                      <path
                        d={"M" + x + " " + y + "V120"}
                        stroke="var(--brand)"
                        strokeDasharray="3 2"
                      />
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r={index === i ? 5 : 3}
                      fill={i === index ? "var(--brand)" : "var(--bg)"}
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
                        fill="var(--dim)"
                      >
                        {i === 0
                          ? "Сейчас"
                          : fmt(
                              d.timeline[i - 1]?.month
                                ? d.timeline[i - 1].month + "-01"
                                : null,
                              { month: "short" },
                            ).slice(0, 3)}
                      </text>
                    )}
                  </g>
                ))}
              </svg>
              <input
                type="range"
                min={0}
                max={last}
                value={index}
                aria-label="Месяц прогноза"
                aria-valuetext={period(index) + ", " + cash(timeline[index])}
                onChange={(e) => select(Number(e.target.value))}
              />
            </div>
          </div>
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
        {!d.goals.length && (
          <p className="partial">
            Добавьте цель и укажите, сколько хотите отложить.
          </p>
        )}
        {d.goals.map((g) => {
          const percent =
            !hidden && g.amount > 0
              ? Math.max(
                  0,
                  Math.min(100, Math.floor((g.balance * 100) / g.amount)),
                )
              : null;
          return (
            <button
              type="button"
              className="row goal"
              key={g.id}
              onClick={() => goal(g)}
            >
              {percent != null ? (
                <span className="completion">
                  <svg viewBox="0 0 52 52" aria-hidden="true">
                    <circle cx="26" cy="26" r="23" stroke="var(--line)" />
                    <circle
                      cx="26"
                      cy="26"
                      r="23"
                      pathLength="100"
                      stroke="var(--brand)"
                      strokeDasharray={percent + " 100"}
                    />
                  </svg>
                  {percent}%
                </span>
              ) : (
                <ShieldCheck />
              )}
              <div>
                <strong>{g.name}</strong>
                <small>
                  {g.amount ? "Из " + cash(g.amount) : "Часть резерва"}
                </small>
              </div>
              <b>{cash(g.balance)}</b>
              <ChevronRight size={16} />
            </button>
          );
        })}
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
