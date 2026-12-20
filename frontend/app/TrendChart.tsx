import { useState } from "react";
import type { Controls } from "./controls";
import { rub } from "./money";
import type { SpendingPeriod } from "./schema";

const compact = new Intl.NumberFormat("ru", {
  notation: "compact",
  maximumFractionDigits: 1,
});

function series(values: number[], daily: boolean) {
  let sum = 0;
  return daily ? values : values.map((v) => (sum += v));
}

export function Trend({
  a,
  b,
  controls,
}: {
  a: SpendingPeriod;
  b: SpendingPeriod;
  controls: Controls;
}) {
  const [mode, setMode] = useState("sum");
  const [index, select] = useState<number>();
  const daily = mode !== "sum";
  const calendar = mode === "calendar";
  const offset = (new Date(a.month + "-01T12:00").getDay() + 6) % 7;
  const values = [series(a.daily, daily), series(b.daily, daily)];
  const count = Math.max(a.daily.length, b.daily.length);
  const last = calendar ? a.daily.length - 1 : count - 1;
  const selected = Math.min(index ?? last, last);
  const high = Math.max(0, ...values.flat()),
    low = Math.min(0, ...values.flat());
  const range = high - low || 1;

  const x = (i: number) => ((i + 0.5) * 600) / count;

  const y = (n: number) => 186 - (170 * (n - low)) / range;

  const points = (s: number[]) => s.map((n, i) => x(i) + "," + y(n)).join(" ");

  const labels = [
    ...new Set(
      Array.from({ length: Math.min(count, 5) }, (_, i) =>
        Math.round((i * (count - 1)) / Math.max(1, Math.min(count, 5) - 1)),
      ),
    ),
  ];

  const valueLabel = (k: number) =>
    values[k][selected] == null ? "—" : rub(values[k][selected]);

  return (
    <section className="trend">
      <div className="trend-top">
        <h3>Динамика расходов</h3>
        {controls.buttons(
          { sum: "Итого", day: "По дням", calendar: "Календарь" },
          mode,
          setMode,
        )}
      </div>
      <div className="legend">
        {[a, b].map((p, k) => (
          <div key={k}>
            <span>{controls.monthName(p.month)}</span>
            <b>{valueLabel(k)}</b>
          </div>
        ))}
      </div>
      {calendar ? (
        <>
          <div className="heatmap" aria-label="Расходы по датам">
            {["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map((name) => (
              <small key={name}>{name}</small>
            ))}
            {a.daily.map((v, i) => (
              <button
                type="button"
                key={i}
                aria-pressed={i === selected}
                aria-label={
                  controls.fmt(a.month + "-" + String(i + 1).padStart(2, "0")) +
                  " · " +
                  rub(v)
                }
                style={{
                  gridColumnStart: i === 0 ? offset + 1 : undefined,
                  backgroundColor:
                    v === 0
                      ? "var(--canvas)"
                      : v < 0
                        ? "color-mix(in srgb,var(--teal) 25%,var(--bg))"
                        : "color-mix(in srgb,var(--brand) " +
                          (10 + Math.sqrt(v / Math.max(...a.daily)) * 42) +
                          "%,var(--bg))",
                }}
                onClick={() => select(i)}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <div className="heat-key">
            Чем ярче цвет, тем больше расходы. Бирюзовый — возвраты превысили
            траты.
          </div>
        </>
      ) : (
        <div
          className="plot"
          onPointerMove={(e) => {
            if (e.pointerType === "mouse") {
              const rect = e.currentTarget.getBoundingClientRect();
              select(
                Math.max(
                  0,
                  Math.min(
                    count - 1,
                    Math.floor(((e.clientX - rect.left) * count) / rect.width),
                  ),
                ),
              );
            }
          }}
        >
          {[...new Set([high, (high + low) / 2, low])].map((tick, i) => (
            <small key={i} style={{ top: y(tick) / 2 + "%" }}>
              {compact.format(tick / 100)}
            </small>
          ))}
          <svg
            viewBox="0 0 600 200"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="spending-fill" x1="0" x2="0" y1="0" y2="1">
                <stop stopColor="var(--brand)" stopOpacity=".22" />
                <stop
                  offset="100%"
                  stopColor="var(--brand)"
                  stopOpacity=".01"
                />
              </linearGradient>
            </defs>
            {[high, low, (high + low) / 2, 0].map((v, i) => (
              <line
                key={i}
                x1={0}
                x2={600}
                y1={y(v)}
                y2={y(v)}
                stroke={v === 0 ? "var(--dim)" : "var(--line)"}
              />
            ))}
            {!daily && (
              <polygon
                points={
                  x(0) +
                  "," +
                  y(0) +
                  " " +
                  points(values[0]) +
                  " " +
                  x(a.daily.length - 1) +
                  "," +
                  y(0)
                }
                fill="url(#spending-fill)"
              />
            )}
            {[1, 0].map((k) => (
              <g key={k} color={k ? "var(--teal)" : "var(--brand)"}>
                {daily ? (
                  values[k].map((v, i) => (
                    <rect
                      key={i}
                      x={x(i) + ((k ? 0.02 : -0.39) * 600) / count}
                      y={Math.min(y(v), y(0))}
                      width={(0.37 * 600) / count}
                      height={Math.abs(y(v) - y(0))}
                      rx="2"
                      fill="currentColor"
                      opacity={i === selected ? 1 : 0.8}
                    />
                  ))
                ) : (
                  <polyline
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={k ? 2 : 3}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    strokeDasharray={k ? "5 5" : undefined}
                    points={points(values[k])}
                  />
                )}
              </g>
            ))}
            <line
              x1={x(selected)}
              x2={x(selected)}
              y1="6"
              y2="192"
              stroke="var(--dim)"
              strokeDasharray="3 4"
            />
          </svg>
          {!daily &&
            [1, 0].map(
              (k) =>
                values[k][selected] != null && (
                  <i
                    key={k}
                    style={{
                      background: k ? "var(--teal)" : "var(--brand)",
                      left: x(selected) / 6 + "%",
                      top: y(values[k][selected]) / 2 + "%",
                    }}
                  />
                ),
            )}
          {labels.map((i) => (
            <span key={i} style={{ left: x(i) / 6 + "%" }}>
              {i + 1}
            </span>
          ))}
          <input
            type="range"
            min="1"
            max={count}
            value={selected + 1}
            onChange={(e) => select(Number(e.target.value) - 1)}
            aria-label="День сравнения"
            aria-valuetext={
              selected + 1 + " число, " + valueLabel(0) + ", " + valueLabel(1)
            }
          />
        </div>
      )}
      <div className="plot-caption" aria-live="polite">
        {daily
          ? selected + 1 + " число"
          : "С 1 по " + (selected + 1) + " число"}{" "}
        · с учётом возвратов
      </div>
    </section>
  );
}
