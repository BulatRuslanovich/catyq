import { Landscape } from "../../Landscape";
import { Analytics } from "../../Analytics";
import type { DashboardModel } from "../dashboard";
import { moods } from "../labels";
import { fmt, monthName, shift } from "../../dates";
import { BalanceStatus, reviewDate } from "./BalanceStatus";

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
  const checkDate = reviewDate(m, d.server_date);
  const toReview = modal === "Сверка месяца" ? rows.filter(review).length : 0;
  const unpaired =
    modal === "Сверка месяца"
      ? rows.filter((t) => t.kind === "transfer" && !t.peer && !t.original)
          .length
      : 0;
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
          <h3>Итоги за {monthName(m)}</h3>
          {line("Ожидаемые доходы", d.expected)}
          {line("Осталось оплатить", d.pending)}
          {line("Прогноз на конец месяца", d.forecast)}
          {toReview
            ? line("Проверить операции", String(toReview), () => {
                close();
                nav(1);
                setScope("review");
              })
            : line("Все операции разобраны", "✓")}
          {unpaired > 0 && line("Переводы без второго счёта", String(unpaired))}
          {items
            .filter((i) => (i.overdue && i.left) || missingIncome(i))
            .map(item)}
          {d.saved < 0 && line("Из накоплений использовано", -d.saved)}
          {d.saved > 0 && line("Отложено за месяц", d.saved)}
          {!plan.closed &&
            d.target > 0 &&
            accounts.some((a) => a.kind === "saving") &&
            d.saved < d.target &&
            line("Записать перевод до цели", d.target - d.saved, () =>
              tx({
                kind: "transfer",
                amount: d.saved - d.target,
                peer: accounts.find((a) => a.kind === "saving")?.id,
                category: "Накопления",
              }),
            )}
          <h3>Остатки по счетам</h3>
          <small>
            Разница показана на дату сверки. После подтверждения Catyq считает
            остаток от введённой суммы.
          </small>
          {d.balances.map((a) => (
            <BalanceStatus
              key={a.id}
              name={acc(a.id)}
              balance={a.balance}
              checked={a.checked}
              difference={a.difference}
              cash={accounts.find((x) => x.id === a.id)?.kind === "cash"}
            />
          ))}
          {!plan.closed &&
            checkDate &&
            primary("Сверить остатки", () =>
              controls.open("Сверка счетов", {
                date: checkDate,
                reserve: controls.amount(d.book.reserve),
                fromMonthReview: true,
              }),
            )}
          <p>
            {plan.closed
              ? "Месяц закрыт. Чтобы изменить записи, откройте его для пересмотра."
              : "Закрытие сохранит итоги месяца. Позже месяц можно открыть для пересмотра."}
          </p>
          <button
            type="button"
            className="outline month-close"
            onClick={() =>
              action(() =>
                write("plans/" + m + "/" + (plan.closed ? "reopen" : "close")),
              )
            }
          >
            {plan.closed ? "Открыть для пересмотра" : "Закрыть месяц"}
          </button>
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
