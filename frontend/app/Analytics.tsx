import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronRight,
} from "lucide-react";
import { useState } from "react";
import type { Controls } from "./controls";
import { rub } from "./money";
import { CapitalChart, DownloadReport, MerchantList } from "./Monthly";
import { useComparison } from "./queries";
import type { Report, Row, SpendingPeriod } from "./schema";
import { Trend } from "./TrendChart";

const percent = new Intl.NumberFormat("ru", {
  style: "percent",
  maximumFractionDigits: 1,
});

const signed = (n: number) => (n > 0 ? "+" : "") + rub(n);

const colors = [
  "var(--brand)",
  "var(--teal)",
  "var(--gold)",
  "var(--violet)",
  "var(--ocean)",
  "var(--dim)",
];

function Breakdown({
  a,
  b,
  selectCategory,
}: {
  a: SpendingPeriod;
  b: SpendingPeriod;
  selectCategory: (s: string) => void;
}) {
  const entries = Object.entries(a.spent)
    .filter(([, n]) => n > 0)
    .sort((l, r) => r[1] - l[1]);
  if (!entries.length) return null;
  const total = entries.reduce((s, [, v]) => s + v, 0);
  const slices = entries.slice(0, 5);
  if (entries.length > 5)
    slices.push(["Остальные", entries.slice(5).reduce((s, [, v]) => s + v, 0)]);
  let offset = 0;
  return (
    <section className="breakdown">
      <h3>Куда ушли деньги</h3>
      <div className="allocation">
        <div className="ring">
          <svg viewBox="0 0 120 120" aria-hidden="true">
            {slices.map(([, v], i) => {
              const start = offset;
              offset += (v / total) * 100;
              return (
                <circle
                  key={i}
                  cx="60"
                  cy="60"
                  r="50"
                  pathLength="100"
                  fill="none"
                  transform="rotate(-90 60 60)"
                  stroke={colors[i]}
                  strokeWidth="17"
                  strokeDasharray={
                    Math.max(
                      0.01,
                      (100 * v) / total - (slices.length > 1 ? 0.75 : 0),
                    ) + " 100"
                  }
                  strokeDashoffset={-start}
                />
              );
            })}
          </svg>
          <span>
            <b>{percent.format(entries[0][1] / total)}</b>
            {entries[0][0]}
          </span>
        </div>
        <div>
          {slices.map(([name, v], i) => (
            <button
              type="button"
              key={i}
              disabled={i === 5}
              onClick={() => selectCategory(name)}
            >
              <i style={{ background: colors[i] }} />
              <span>
                {name}
                <small>
                  {percent.format(v / total)}
                  {i < 5 &&
                    b.activity &&
                    " · " + signed(v - (b.spent[name] ?? 0))}
                </small>
              </span>
              <b>{rub(v)}</b>
              {i < 5 && <ChevronRight size={14} />}
            </button>
          ))}
        </div>
      </div>
      {Object.values(a.spent).some((n) => n < 0) && (
        <small>Доли рассчитаны по категориям с положительными расходами.</small>
      )}
    </section>
  );
}

export function Analytics({
  d,
  previous,
  controls,
  selectCategory,
  edit,
}: {
  d: Report;
  previous: string;
  controls: Controls;
  selectCategory: (s: string) => void;
  edit: (t: Row) => void;
}) {
  const [draft, setDraft] = useState(
    previous < "1900-01" ? "1900-02" : previous,
  );
  const month =
    /^\d{4}-(0[1-9]|1[0-2])$/.test(draft) &&
    draft >= "1900-01" &&
    draft <= "2200-12"
      ? draft
      : "";
  const query = useComparison(d.month, month, d.version, d.server_date);
  const { selected: a, comparison: b } = query.data ?? {};
  const { monthName, line } = controls;
  const change = a && b ? a.gross - b.gross : 0;
  const peak = Math.max(0, ...(a?.daily ?? []));
  const peakDay = (a?.daily.indexOf(peak) ?? 0) + 1;
  const purchases = d.rows
    .filter(
      (t) =>
        t.kind === "expense" && +t.date.slice(-2) <= (a?.daily.length ?? 31),
    )
    .sort((l, r) => l.amount - r.amount)
    .slice(0, 5);
  return (
    <div className="analytics">
      <div className="periods">
        <div>
          <small>Выбранный месяц</small>
          <strong>{monthName(d.month)}</strong>
          {d.month <= d.server_date.slice(0, 7) && (
            <DownloadReport month={d.month} />
          )}
        </div>
        <label>
          Сравнить с периодом
          <div className="compare-picker">
            <span>
              {month ? monthName(month) : "Выбрать месяц"}{" "}
              <CalendarDays size={16} />
            </span>
            <input
              aria-label="Сравнить с периодом"
              type="month"
              min="1900-01"
              max="2200-12"
              placeholder="ГГГГ-ММ"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          </div>
        </label>
      </div>
      {!month && <p>Выберите месяц с января 1900 по декабрь 2200 года.</p>}
      {query.isLoading && <p role="status">Загрузка отчёта…</p>}
      {query.isError && (
        <p role="alert">
          Не удалось загрузить отчёт.{" "}
          <button type="button" onClick={() => query.refetch()}>
            Повторить
          </button>
        </p>
      )}
      {a && b && (
        <>
          <div className="summary-stats">
            <div>
              <small>
                Расходы · 1–{a.daily.length}{" "}
                {controls.fmt(a.month + "-01").split(" ")[1]}
              </small>
              <em>{rub(a.gross)}</em>
              {b.activity ? (
                <span
                  className={change > 0 ? "rise" : change < 0 ? "drop" : ""}
                >
                  {change > 0 ? (
                    <ArrowUpRight size={16} />
                  ) : change < 0 ? (
                    <ArrowDownRight size={16} />
                  ) : null}
                  {change ? signed(change) : "Без изменений"}
                  {change !== 0 && b.gross > 0
                    ? " (" + percent.format(Math.abs(change) / b.gross) + ")"
                    : ""}
                </span>
              ) : (
                <span>В месяце сравнения нет трат</span>
              )}
            </div>
            <div>
              <small>В среднем в день</small>
              <strong>{rub(Math.trunc(a.gross / a.daily.length))}</strong>
              <span>
                {monthName(b.month)} ·{" "}
                {rub(Math.trunc(b.gross / b.daily.length))}
              </span>
            </div>
            <div>
              <small>Пик расходов</small>
              <strong>{peak ? rub(peak) : "—"}</strong>
              <span>
                {peak
                  ? controls.fmt(
                      a.month + "-" + String(peakDay).padStart(2, "0"),
                    )
                  : "Нет трат"}
              </span>
            </div>
          </div>
          {(a.partial || b.partial) && (
            <p className="coverage">
              Учёт за{" "}
              {[a, b]
                .filter((p) => p.partial)
                .map((p) => monthName(p.month))
                .join(", ")}{" "}
              неполный. Учтены только записанные операции.
            </p>
          )}
          {a.activity || b.activity ? (
            <Trend key={month} a={a} b={b} controls={controls} />
          ) : (
            <div className="empty">
              <ChartNoAxesCombined />
              <h3>Пока нет расходов</h3>
              <p>
                Здесь появится график после первой покупки или импорта выписки.
              </p>
            </div>
          )}
          <Breakdown a={a} b={b} selectCategory={selectCategory} />
          <MerchantList period={a} />
          <CapitalChart
            history={query.data?.history ?? []}
            controls={controls}
          />
          <h3>Сравнение месяцев</h3>
          <div className="report">
            <div>
              <strong>Показатель</strong>
              <strong>
                {monthName(a.month)} · 1–{a.daily.length}
              </strong>
              <strong>
                {monthName(b.month)} · 1–{b.daily.length}
              </strong>
              <strong>Разница</strong>
            </div>
            {(
              [
                ["received", "Получено"],
                ["gross", "Расходы"],
                ["average", "Средний чек"],
                ["result", "Итог"],
                ["saved", "Накопления"],
              ] as const
            ).map(([k, title]) => (
              <div key={k}>
                <span>{title}</span>
                <b>{rub(a[k])}</b>
                <span>{rub(b[k])}</span>
                <span>{signed(a[k] - b[k])}</span>
              </div>
            ))}
            {[...new Set([...Object.keys(a.spent), ...Object.keys(b.spent)])]
              .sort(
                (l, r) =>
                  Math.abs((a.spent[r] ?? 0) - (b.spent[r] ?? 0)) -
                  Math.abs((a.spent[l] ?? 0) - (b.spent[l] ?? 0)),
              )
              .map((k) => (
                <button type="button" key={k} onClick={() => selectCategory(k)}>
                  <span>{k}</span>
                  <b>{rub(a.spent[k] ?? 0)}</b>
                  <span>{rub(b.spent[k] ?? 0)}</span>
                  <span>{signed((a.spent[k] ?? 0) - (b.spent[k] ?? 0))}</span>
                </button>
              ))}
          </div>
          {a.month >= "2026-12" !== b.month >= "2026-12" && (
            <p className="coverage">
              С декабря 2026 года расходы на жильё и продукты относятся к
              самостоятельной жизни.
            </p>
          )}
          {purchases.length > 0 && (
            <>
              <h3>Крупные покупки</h3>
              {purchases.map((t) => (
                <div key={t.id}>{line(t.name, t.amount, () => edit(t))}</div>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}
