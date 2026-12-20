import { useState } from "react";
import { FileDown } from "lucide-react";
import type { CapitalPoint, SpendingPeriod } from "./schema";
import type { Controls } from "./controls";
import { rub } from "./money";

export function DownloadReport({ month }: { month: string }) {
  const [state, set] = useState("ready");

  async function download() {
    set("busy");
    try {
      const r = await fetch("/api/v1/reports/monthly.pdf?month=" + month, {
        cache: "no-store",
      });
      if (
        !r.ok ||
        !r.headers.get("content-type")?.startsWith("application/pdf")
      )
        throw Error();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await r.blob());
      a.download = "catyq-" + month + ".pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      set("ready");
    } catch {
      set("error");
    }
  }

  return (
    <>
      <button
        type="button"
        className="pdf-action"
        aria-label={
          state === "busy" ? undefined : "Скачать PDF с отчётом за месяц"
        }
        aria-busy={state === "busy"}
        disabled={state === "busy"}
        onClick={download}
      >
        <FileDown size={16} />
        {state === "busy" ? "Создаём…" : "Скачать PDF"}
      </button>
      {state === "error" && (
        <small role="alert">Не удалось скачать отчёт. Повторите попытку.</small>
      )}
    </>
  );
}

export function MerchantList({ period }: { period: SpendingPeriod }) {
  const [all, expand] = useState(false);
  const shops = period.merchants ?? [];
  if (!shops.length) return null;
  return (
    <section className="shops">
      <h3>Места покупок</h3>
      <small>
        По названию операции, с учётом возвратов · 1–{period.daily.length} число
      </small>
      {shops.slice(0, all ? 10 : 5).map((shop, i) => (
        <div key={shop.name}>
          <span>{i + 1}</span>
          <div>
            <strong>{shop.name}</strong>
            <small>Покупок · {shop.count}</small>
            <i>
              <i
                style={{ width: (100 * shop.amount) / shops[0].amount + "%" }}
              />
            </i>
          </div>
          <b>{rub(shop.amount)}</b>
        </div>
      ))}
      {shops.length > 5 && (
        <button
          type="button"
          className="pdf-action"
          aria-expanded={all}
          onClick={() => expand(!all)}
        >
          {all ? "Свернуть" : "Показать все " + shops.length}
        </button>
      )}
    </section>
  );
}

export function CapitalChart({
  history,
  controls,
}: {
  history: CapitalPoint[];
  controls: Controls;
}) {
  const [month, select] = useState("");
  const current = history.find((p) => p.month === month) ?? history.at(-1);
  const numbers = history.flatMap((p) => [p.total, p.capital]);
  const high = Math.max(0, ...numbers),
    low = Math.min(0, ...numbers);

  const level = (n: number) => (100 * (high - n)) / (high - low || 1);

  const bar = (n: number) => ({
    top: Math.min(level(0), level(n)) + "%",
    height: Math.abs(level(0) - level(n)) + "%",
  });

  const diff = current ? current.total - history[0].total : 0;
  return (
    <section className="wealth">
      <h3>Динамика капитала</h3>
      {!current ? (
        <small>Здесь появятся остатки после первой сверки счетов.</small>
      ) : (
        <>
          <div className="wealth-summary" aria-live="polite">
            <span>
              {controls.fmt(current.date, {
                day: "numeric",
                month: "long",
                year: "numeric",
              })}
            </span>
            <div className="legend">
              <div>
                <span>Все счета</span>
                <b>{rub(current.total)}</b>
              </div>
              <div>
                <span>Из них накопления</span>
                <b>{rub(current.capital)}</b>
              </div>
            </div>
            {current !== history[0] && (
              <small>
                Изменение с{" "}
                {controls.fmt(history[0].date, {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}{" "}
                · {diff > 0 ? "+" : ""}
                {rub(diff)}
              </small>
            )}
          </div>
          <div className="wealth-chart">
            {history.map((p, i) => (
              <button
                type="button"
                key={p.month}
                aria-pressed={p === current}
                aria-label={
                  controls.monthName(p.month) +
                  " · " +
                  rub(p.total) +
                  " · накопления " +
                  rub(p.capital)
                }
                onClick={() => select(p.month)}
              >
                <span>
                  <i style={bar(p.total)} />
                  <i style={bar(p.capital)} />
                </span>
                <small>
                  {history.length > 7 && i % 2 === 1 && i !== history.length - 1
                    ? ""
                    : controls
                        .fmt(p.month + "-01", { month: "short" })
                        .replace(".", "")}
                </small>
              </button>
            ))}
          </div>
          <small>
            {history.length === 1 ? "Пока есть данные за один месяц. " : ""}
            Остатки за последние 12 месяцев.{" "}
            {history.some((p) => p.partial)
              ? "Для части периода известны не все остатки. "
              : ""}
            Долги не вычитаются.
          </small>
        </>
      )}
    </section>
  );
}
