import { Landscape } from "../../Landscape";
import { Analytics } from "../../Analytics";
import type { DashboardModel } from "../dashboard";
import { moods } from "../labels";
import { fmt, shift } from "../../dates";

type Model = Pick<
  DashboardModel,
  | "draw"
  | "art"
  | "modal"
  | "m"
  | "rows"
  | "accounts"
  | "items"
  | "setScope"
  | "close"
  | "action"
  | "write"
  | "tx"
  | "nav"
  | "listing"
  | "review"
  | "missingIncome"
  | "item"
  | "dayRows"
  | "controls"
  | "d"
  | "plan"
  | "fields"
>;

export function ReportsDialogs({ model }: { model: Model }) {
  const {
    draw,
    art,
    modal,
    m,
    rows,
    accounts,
    items,
    setScope,
    close,
    action,
    write,
    tx,
    nav,
    listing,
    review,
    missingIncome,
    item,
    dayRows,
    controls,
    d,
    plan,
    fields,
  } = model;
  const { cash, acc, buttons, primary, line } = controls;
  const { f, select } = fields;
  return (
    <>
      {" "}
      {modal === "Прогноз по дням" && (
        <>
          <p>
            Сначала платежи и дневной лимит, затем поступления. После границы
            периода показан только план. Резерв уже вычтен. Лимиты категорий в
            этот прогноз не входят.
          </p>
          {dayRows.map((r) => (
            <details key={r.date}>
              <summary>
                {fmt(r.date)} · {cash(r.projected_balance ?? r.balance)}
              </summary>
              {line("Списания", r.out)}
              {line("Приход", r.income)}
              {r.spending != null && line("На каждый день", r.spending)}
              {line("Минимум", cash(r.projected_low ?? r.low))}
              {r.warnings.map((w) =>
                line(acc(w.account) + " · нехватка", w.missing),
              )}
            </details>
          ))}
        </>
      )}
      {modal === "Сверка месяца" && (
        <>
          {line("Ожидаемые доходы", d.expected)}
          {line("Проверить", String(rows.filter(review).length), () => {
            close();
            nav(1);
            setScope("review");
          })}
          {line("Осталось оплатить", d.pending)}
          {line("До конца месяца", d.forecast)}
          {items
            .filter((i) => (i.overdue && i.left) || missingIncome(i))
            .map(item)}
          {line(
            "Переводы без второй стороны",
            String(
              rows.filter(
                (t) => t.kind === "transfer" && !t.peer && !t.original,
              ).length,
            ),
          )}
          {!plan.closed &&
            accounts.some((a) => a.kind === "saving") &&
            d.saved < d.target &&
            line("Подтвердить перевод в накопления", d.target - d.saved, () =>
              tx({
                kind: "transfer",
                amount: d.saved - d.target,
                peer: accounts.find((a) => a.kind === "saving")?.id,
                category: "Накопления",
              }),
            )}
          {d.balances.map((a) =>
            line(acc(a.id) + " · расхождение", cash(a.difference)),
          )}
          {primary(
            plan.closed ? "Открыть для пересмотра" : "Закрыть месяц",
            () =>
              action(() =>
                write("plans/" + m + "/" + (plan.closed ? "reopen" : "close")),
              ),
          )}
        </>
      )}
      {modal === "Отчёты" && (
        <Analytics
          key={m}
          d={d}
          previous={shift(m, -1)}
          controls={controls}
          selectCategory={(k) => {
            close();
            listing(k);
          }}
          edit={tx}
        />
      )}
      {modal === "Реакции маскота" && (
        <>
          {buttons(
            { classic: "Классика", manga: "Манга" },
            art ? "manga" : "classic",
            draw,
          )}
          {!art && (
            <div className="fields">
              {select("season", "Сезон", ["Зима", "Весна", "Лето", "Осень"])}
              {select("time", "Время", ["Утро", "День", "Вечер", "Ночь"])}
            </div>
          )}
          <div className="gallery">
            {moods.map((s, i) => (
              <div key={s}>
                {art ? (
                  <img alt="" src={"/m" + i + ".webp"} />
                ) : (
                  <Landscape
                    mood={i}
                    season={Number(f.season)}
                    time={Number(f.time)}
                  />
                )}
                {s}
              </div>
            ))}
          </div>
          <button
            className="outline"
            type="button"
            onClick={() => draw("auto")}
          >
            Как в оформлении сайта
          </button>
          {primary("Готово", close)}
        </>
      )}
    </>
  );
}
