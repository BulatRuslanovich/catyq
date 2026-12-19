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
export function daysLabel(n: number) {
  const ru = new Intl.PluralRules("ru").select(n);
  return ru === "one" ? "день" : ru === "few" ? "дня" : "дней";
}
type Props = {
  d: Report;
  visit: (id: string, date: string) => void;
  motion: string;
  art: boolean;
  calc: () => void;
  pastMonth: boolean;
  currentMonth: boolean;
  headline: string;
  hidden: boolean;
  time: 0 | 1 | 2 | 3;
  season: number;
  gallery: () => void;
  moods: string[];
  mood: number;
  src: (k: number, s?: number, t?: number) => string;
  reaction: number | undefined;
  items: Item[];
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
  visit,
  motion,
  art,
  calc,
  pastMonth,
  currentMonth,
  headline,
  hidden,
  time,
  season,
  gallery,
  moods,
  mood,
  src,
  reaction,
  items,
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
  const q = d.day_budget;
  const forecast = () => open("Прогноз по дням");
  const period = d.salary ? "До зарплаты" : "До конца месяца";
  const events = q?.events ?? [];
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
                  : !q
                    ? "Уточните остатки"
                    : "Осталось на сегодня"}
            </span>
            <em
              style={{
                fontSize: `min(var(--headline-max), ${Math.min(21, 158 / headline.length)}cqi)`,
              }}
            >
              {headline}
            </em>
            <span className="daily-caption">
              {pastMonth ? (
                "Доходы за вычетом расходов"
              ) : q ? (
                <>
                  {period} · {q.days} {daysLabel(q.days)}
                  {d.salary && (
                    <>
                      <br />
                      {fmt(d.salary)}
                    </>
                  )}
                </>
              ) : (
                "Укажите остаток счёта"
              )}
            </span>
            <strong>
              Как посчитано <ChevronRight size={16} />
            </strong>
          </button>
          <button
            className={"picture time" + time + " season" + season}
            data-scene={art ? mood : undefined}
            onClick={gallery}
            aria-label={hidden ? "Маскот" : moods[mood]}
          >
            <img key={art ? mood : "classic"} alt="" src={src(mood)} />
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
        {!pastMonth && q && (
          <>
            <button className="day-meter" onClick={calc}>
              <span>
                Потрачено <b>{cash(q.spent)}</b> из <b>{cash(q.limit)}</b>
              </span>
              {!hidden && (
                <>
                  <b>{q.usage}%</b>
                  <span className="day-track" aria-hidden>
                    <i style={{ width: q.usage + "%" }} />
                  </span>
                  {q.over > 0 && (
                    <strong>Лимит превышен на {cash(q.over)}</strong>
                  )}
                </>
              )}
            </button>
            {!hidden && q.risk && (
              <button className="shortfall notice" onClick={forecast}>
                {q.guide === 0
                  ? "На обязательные платежи"
                  : "При расходах по " + cash(q.guide) + " в день"}{" "}
                {fmt(q.risk.date)} не хватит {cash(q.risk.amount)}.{" "}
                {q.limit < q.guide ? "Лимит снижен." : "Проверьте платежи."}
              </button>
            )}
            {!hidden &&
              q.late.map((e) => (
                <button
                  key={e.id + e.date}
                  className="notice"
                  onClick={() => visit(e.id, e.date)}
                >
                  <Banknote size={18} />
                  {e.name} · {fmt(e.date)} · Подтвердить доход или перенести
                </button>
              ))}
            <div className="budget-strip">
              {line("На картах", d.card, () => open("Счета"))}
              {line("На накопительных", d.capital, () => open("Счета"))}
              {line("Всего на счетах", d.total, () => open("Счета"))}
              {line("Резерв", d.reserve, calc)}
            </div>
            {!hidden && q.transfer > 0 && (
              <button className="notice" onClick={() => open("Счета")}>
                Для трат сегодня можно перевести {cash(q.transfer)} с
                накопительного счёта
              </button>
            )}
            {!d.salary && (
              <button
                className="notice"
                onClick={() => editPlan(plan, "Бюджет")}
              >
                Пока считаем до конца месяца. Укажите дату и сумму зарплаты
              </button>
            )}
            {!hidden && q.expected > 0 && (
              <button className="income-note" onClick={calc}>
                {events
                  .filter((e) => e.amount > 0)
                  .map((e) => (
                    <span key={e.id + e.date}>
                      В расчёте · {e.name} {cash(e.amount)} · {fmt(e.date)}
                    </span>
                  ))}
                Без поступлений — {cash(q.without_income)} в день
              </button>
            )}
          </>
        )}
        {!!d.unknown_accounts && (
          <button className="notice" onClick={() => open("Счета")}>
            Учтены только известные остатки · Сверить счета
          </button>
        )}
      </section>
      <section className="upcoming">
        <h2>
          Ближайшие события<button onClick={() => nav(2)}>Весь план</button>
        </h2>
        {q && !pastMonth ? (
          <>
            {events.slice(0, 4).map((e) => {
              const local = items.find(
                (i) => i.id === e.id && e.date.startsWith(d.month),
              );
              return local
                ? item(local)
                : line(e.name + " · " + fmt(e.date), e.amount, () =>
                    visit(e.id, e.date),
                  );
            })}
            {d.salary &&
              line("Зарплата", fmt(d.salary), () => visit("", d.salary!))}
            {!events.length && !d.salary && <p>Нет предстоящих платежей</p>}
          </>
        ) : (
          pending.slice(0, 3).map(item)
        )}
        <button className="outline" onClick={() => event()}>
          <Plus size={19} /> Запланировать
        </button>
        {!pastMonth && q && (
          <>
            <h2>
              {period}
              <button onClick={forecast}>По дням</button>
            </h2>
            {line("Обязательные платежи", q.pending, calc)}
            {line("Доступно сейчас", q.available, calc)}
            {line("Ожидается", q.expected, calc)}
            {line(
              "Бюджет на " + q.days + " " + daysLabel(q.days),
              q.balance,
              calc,
            )}
            {line("Прогноз остатка с резервом", q.projected, calc)}
          </>
        )}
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
