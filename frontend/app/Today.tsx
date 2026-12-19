import {
  ChevronRight,
  Banknote,
  Plus,
  ShoppingBasket,
  ChevronDown,
  Wallet,
  PiggyBank,
} from "lucide-react";
import type { Report, Plan, Item, Category, Account } from "./schema";
import type { Controls } from "./controls";
type Props = {
  d: Report;
  motion: string;
  art: boolean;
  calc: () => void;
  pastMonth: boolean;
  currentMonth: boolean;
  lowCash: boolean;
  headline: string;
  hidden: boolean;
  shortfall: boolean;
  time: 0 | 1 | 2 | 3;
  season: number;
  gallery: () => void;
  moods: string[];
  mood: number;
  src: (k: number, s?: number, t?: number) => string;
  reaction: number | undefined;
  items: Item[];
  missingIncome: (i: Item) => boolean | undefined;
  event: (i?: Partial<Item>) => void;
  nav: (i: number) => void;
  pending: Item[];
  item: (i: Item) => React.ReactNode;
  editPlan: (p: Plan, title: string) => void;
  plan: Plan;
  cats: Category[];
  category: (c: Category) => React.ReactNode;
  accounts: Account[];
  accountEdit: (a: Account) => void;
  listing: (s: string) => void;
  controls: Controls;
};
export function Today({
  d,
  motion,
  art,
  calc,
  pastMonth,
  currentMonth,
  lowCash,
  headline,
  hidden,
  shortfall,
  time,
  season,
  gallery,
  moods,
  mood,
  src,
  reaction,
  items,
  missingIncome,
  event,
  nav,
  pending,
  item,
  editPlan,
  plan,
  cats,
  category,
  accounts,
  accountEdit,
  listing,
  controls,
}: Props) {
  const { cash, fmt, open, line } = controls;
  return (
    <div className="grid home">
      <section className="overview">
        <div
          className={
            "hero " +
            (d.stale ? "stale " : "") +
            (motion === "hide" ? "plain" : "") +
            (art ? " ink" : " color")
          }
        >
          <button className="figures" onClick={calc}>
            <span className="daily-label">
              {pastMonth
                ? "Итог месяца"
                : !currentMonth
                  ? "В день по плану"
                  : d.stale || lowCash || d.card == null || d.expected > 0
                    ? "На сегодня по плану"
                    : "Можно потратить сегодня"}
            </span>
            <em
              style={{
                fontSize: `min(var(--headline-max), ${Math.min(21, 158 / headline.length)}cqi)`,
              }}
            >
              {headline}
            </em>
            <span className="daily-caption">
              {pastMonth
                ? "Доходы за вычетом расходов"
                : d.forecast > 0 && !hidden
                  ? cash(d.forecast) +
                    " на " +
                    d.days +
                    " дн." +
                    (d.expected ? " с поступлениями" : "")
                  : hidden
                    ? "Бюджет на день"
                    : "Бюджет на день исчерпан"}
            </span>
            {shortfall && (
              <span className="shortfall">
                На весь план не хватает <b>{cash(-d.free)}</b>
              </span>
            )}
            {!hidden && !pastMonth && !shortfall && d.mood === 3 && (
              <span>Близко к лимиту</span>
            )}
            <strong>
              Как посчитано <ChevronRight size={16} />
            </strong>
          </button>
          <button
            className={"picture time" + time + " season" + season}
            onClick={gallery}
            aria-label={hidden ? "Маскот" : moods[mood]}
          >
            <img alt="" src={src(mood)} />
            {!hidden && reaction != null && (
              <span
                className={"celebration reaction" + reaction}
                aria-label={moods[reaction]}
              >
                {Array.from({ length: 9 }, (_, i) => (
                  <i
                    key={i}
                    style={{
                      left: i * 11 + 3 + "%",
                      animationDelay: i * 0.14 + "s",
                    }}
                  >
                    {reaction === 2 ? "₽" : reaction === 5 ? "✦" : "✧"}
                  </i>
                ))}
              </span>
            )}
            {art && (
              <span aria-hidden="true" className="spark">
                {["❄", "❀", "✦", "❧"][season]}
              </span>
            )}
          </button>
        </div>
        {!pastMonth && (
          <div className="budget-strip">
            {line("На картах", cash(d.card), () => open("Счета"))}
            {line("Доступно сейчас", d.available, calc)}
            {line("Зарплата", d.salary ? fmt(d.salary) : "Указать дату", () =>
              nav(2),
            )}
            {d.salary_daily != null &&
              line("В день до зарплаты", d.salary_daily, () =>
                open("Прогноз по дням"),
              )}
          </div>
        )}
        {!!d.unknown_accounts && (
          <button className="notice" onClick={() => open("Счета")}>
            Учтены только известные остатки · Сверить счета
          </button>
        )}
        {!hidden &&
          items.filter(missingIncome).map((i) => (
            <button key={i.id} className="notice" onClick={() => event(i)}>
              <Banknote size={18} />
              {i.name} · {fmt(i.date)} · Подтвердить доход{" "}
              <ChevronRight size={16} />
            </button>
          ))}
        {!hidden &&
          (lowCash ||
            d.flow.some((r) => r.warnings.length && (r.low ?? -1) >= 0)) && (
            <button className="notice" onClick={() => open("Прогноз по дням")}>
              Пополните карту со своего счёта
            </button>
          )}
        {!hidden && d.shortage && (
          <p className="warning">
            {fmt(d.shortage.date)} на обязательные платежи может не хватить{" "}
            {cash(d.shortage.amount)}
          </p>
        )}
      </section>
      <section className="upcoming">
        <h2>
          Ближайшие платежи
          <button onClick={() => nav(2)}>Весь план</button>
        </h2>
        {pending
          .slice()
          .sort((a, b) => (a.date || "z").localeCompare(b.date || "z"))
          .slice(0, 3)
          .map(item)}
        {!pending.length && <p>Все платежи выполнены</p>}
        <button className="outline" onClick={() => event()}>
          <Plus size={19} /> Запланировать
        </button>
      </section>
      <div className="monthly">
        <h2>
          За месяц
          <button onClick={() => open("Сверка месяца")}>Сверить месяц</button>
        </h2>
        <div className="summary-list">
          <section className="expenses">
            <details>
              <summary>
                <ShoppingBasket />
                <span>
                  Расходы<b>{cash(d.gross)}</b>
                </span>
                <ChevronDown />
              </summary>
              <div className="summary-body">
                <div className="spend">
                  <button onClick={() => nav(1)}>
                    Все операции <ChevronRight size={16} />
                  </button>
                  <button onClick={() => editPlan(plan, "Бюджет")}>
                    Лимиты <b>{cash(cats.reduce((s, c) => s + c.limit, 0))}</b>
                  </button>
                </div>
                {cats.map(category)}
              </div>
            </details>
          </section>
          <section className="accounts">
            <details>
              <summary>
                <Wallet />
                <span>
                  На текущих счетах
                  <b>
                    {d.cash == null && !hidden
                      ? "Остаток не подтверждён"
                      : cash(d.cash)}
                  </b>
                </span>
                <ChevronDown />
              </summary>
              <div className="summary-body">
                {accounts.map((a, i) =>
                  line(
                    a.name,
                    d.balances[i]?.balance ?? "Указать остаток",
                    () => accountEdit(a),
                  ),
                )}
                {d.low != null &&
                  line("Минимум до поступления", d.low, () =>
                    open("Прогноз по дням"),
                  )}
                {d.next && line("Следующее поступление", fmt(d.next))}
                <button className="outline" onClick={() => open("Счета")}>
                  Сверить счета
                </button>
              </div>
            </details>
          </section>
          <section className="savings">
            <details>
              <summary>
                <PiggyBank />
                <span>
                  Накопления<b>{cash(d.capital)}</b>
                </span>
                <ChevronDown />
              </summary>
              <div className="summary-body">
                <button className="fund" onClick={() => nav(3)}>
                  <span>
                    В резерве<b>{cash(d.reserve)}</b>
                  </span>
                  <ChevronRight size={18} />
                </button>
                {line("Цель месяца", d.target, () => editPlan(plan, "Бюджет"))}
                {line("Переведено", d.saved, () => listing("Перевод"))}
                {line("Накоплено ранее", d.previous_capital)}
              </div>
            </details>
          </section>
        </div>
      </div>
    </div>
  );
}
