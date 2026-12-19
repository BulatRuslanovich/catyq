import { loanReserve } from "./money";
import { BudgetLinks } from "./BudgetBasics";
import {
  ArrowRight,
  CalendarDays,
  CircleAlert,
  Info,
  MessageCircle,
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

export function MascotStatus({
  d,
  status,
  hidden,
  controls: { cash, fmt },
}: {
  d: Report;
  status: string;
  hidden: boolean;
  controls: Pick<Controls, "cash" | "fmt">;
}) {
  if (hidden || d.stale || d.plan.closed || !status) return null;
  const card = d.card_hint;
  const accounts = d.book.accounts;
  const loan = d.loan_hint;
  const hint = d.category_hint;
  const pace = d.payday_hint;
  return (
    <div className="mascot-status" role="status" aria-label="Статус маскота">
      <MessageCircle size={17} aria-hidden />
      <strong>{status}</strong>
      {card && (
        <span>
          {accounts.filter((a) => a.kind !== "saving" && a.kind !== "cash")
            .length > 1
            ? "На картах"
            : "На карте"}{" "}
          {cash(card.card)}.{" "}
          {accounts.filter((a) => a.kind === "saving").length > 1
            ? "С накопительных счетов"
            : "С накопительного"}{" "}
          можно перевести до {cash(card.available)}, сохранив резерв.
        </span>
      )}
      {pace && (
        <>
          <span>
            При таком темпе к зарплате{" "}
            {pace.remaining < 0
              ? "не хватит " + cash(-pace.remaining)
              : pace.remaining === 0
                ? "свободных денег не останется"
                : "останется " + cash(pace.remaining)}
          </span>
          <small>
            В среднем за {pace.days} дней — {cash(pace.average)} в день. Остаток
            без резерва.
          </small>
        </>
      )}
      {loan &&
        (loan.percent == null ? (
          <>
            <span>На досрочный взнос отложено {cash(loan.saved)}</span>
            <small>Укажите сумму взноса в «Цели → На кредит».</small>
          </>
        ) : (
          <>
            <span>
              На досрочный взнос собрано {loan.percent}%
              {loan.percent === 100 && " — цель достигнута"}
            </span>
            <progress
              aria-label="Накоплено на досрочный взнос"
              max={100}
              value={loan.percent}
            />
            <small>
              {loan.saved < loan.target
                ? `${cash(loan.saved)} из ${cash(loan.target)} · Осталось ${cash(loan.target - loan.saved)}`
                : `Накоплено ${cash(loan.saved)} при цели ${cash(loan.target)}`}
            </small>
          </>
        ))}
      {hint && (
        <>
          <span>
            «{hint.category}» — на {Math.abs(hint.percent)}%{" "}
            {hint.percent > 0 ? "больше" : "меньше"} обычного
          </span>
          <small>
            {hint.days > 1 && "1–"}
            {fmt(d.month + "-" + String(hint.days).padStart(2, "0"))} ·{" "}
            {cash(hint.amount)}. Среднее за те же дни ({hint.months} мес.) —{" "}
            {cash(hint.average)}.
          </small>
        </>
      )}
    </div>
  );
}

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
  const { cash, fmt, open, line, row, monthName } = controls;
  const q = d.day_budget;
  const source = d.book.reserve_account;
  const savedBalance = source ? controls.balance(source) : null;
  const reserveDetails =
    currentMonth && !plan.closed
      ? () =>
          open("Мой резерв", {
            account: source || "",
            reserve: controls.amount(d.reserve),
          })
      : calc;
  const forecast = () => open("Прогноз по дням");
  const period = d.salary ? "До зарплаты" : "До конца месяца";
  const events = q?.events ?? [];
  const salary = items.find(
    (i) =>
      i.kind === "income" &&
      i.date === d.salary &&
      /^(salary|advance)(@|$)/.test(i.id) &&
      i.left > 0,
  );
  const showMeter = q && (hidden || q.limit > 0 || q.spent !== 0 || !q.risk);
  return (
    <div className="grid home">
      <section className="overview">
        <div className="day-card">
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
                      : "Осталось на сегодня"}{" "}
                <Info size={15} />
              </span>
              <em
                style={{
                  fontSize: `min(var(--headline-max), ${Math.min(30, 165 / headline.length)}cqi)`,
                }}
              >
                {headline.endsWith("₽") ? (
                  <>
                    {headline.slice(0, -1)}
                    <small>₽</small>
                  </>
                ) : (
                  headline
                )}
              </em>
              <span className="daily-caption">
                {pastMonth ? (
                  "Доходы за вычетом расходов"
                ) : q ? (
                  <>
                    {period} {q.days} {daysLabel(q.days)}
                  </>
                ) : (
                  "Укажите остаток счёта"
                )}
              </span>
              <strong>
                Как посчитано <ArrowRight size={16} />
              </strong>
            </button>
            <button
              className="picture"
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
            </button>
          </div>
          {currentMonth && (
            <MascotStatus
              d={d}
              status={moods[mood]}
              hidden={hidden || motion === "hide"}
              controls={controls}
            />
          )}
          {!pastMonth && q && (
            <>
              <div
                className="budget-strip"
                role="group"
                aria-label="Счета и бюджет"
              >
                {line("На картах", d.card, () => open("Счета"))}
                {line("На накопительных", d.capital, () => open("Счета"))}
                {line("Резерв на кредит", loanReserve(d.goals), reserveDetails)}
                {line("Обязательные платежи", q.pending, calc)}
                {line(
                  d.salary
                    ? "Доступно до зарплаты"
                    : "Доступно до конца месяца",
                  q.balance,
                  calc,
                )}
              </div>
              {showMeter && (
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
              )}
              {!hidden && q.risk && (
                <button className="shortfall notice" onClick={forecast}>
                  <CircleAlert size={20} />
                  <span>
                    <b>
                      {fmt(q.risk.date)} не хватит {cash(q.risk.amount)}
                    </b>
                    {q.guide > 0 && (
                      <>
                        При расходах по {cash(q.guide)} в день.{" "}
                        {q.limit < q.guide && "Лимит снижен. "}
                      </>
                    )}
                    Проверить платежи
                  </span>
                  <ChevronRight size={17} />
                </button>
              )}
            </>
          )}
        </div>
        {currentMonth && !d.plan.closed && (
          <BudgetLinks d={d} controls={controls} />
        )}
        {!pastMonth && q && (
          <>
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
            {!hidden && q.transfer > 0 && (
              <button className="notice" onClick={() => open("Счета")}>
                Для трат сегодня можно перевести {cash(q.transfer)} с
                накопительного счёта
              </button>
            )}
            {!d.salary && (
              <button
                className="notice"
                onClick={() =>
                  currentMonth && !plan.closed
                    ? open("Ближайшая зарплата")
                    : editPlan(plan, "Бюджет")
                }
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
          Ближайшие события
          <button onClick={() => nav(2)}>
            Весь план <ArrowRight size={15} />
          </button>
        </h2>
        <div className="payments">
          {q && !pastMonth ? (
            <>
              {events.slice(0, 4).map((e) => {
                const local = items.find(
                  (i) => i.id === e.id && e.date.startsWith(d.month),
                );
                return local
                  ? item(local)
                  : row(
                      e.id + e.date,
                      e.amount > 0 ? Banknote : Wallet,
                      e.name,
                      fmt(e.date),
                      e.amount > 0 && !hidden
                        ? "+" + cash(e.amount)
                        : cash(e.amount),
                      () => visit(e.id, e.date),
                    );
              })}
              {d.salary &&
                row(
                  "next-payday",
                  Banknote,
                  "Зарплата",
                  fmt(d.salary),
                  salary
                    ? hidden
                      ? cash(salary.left)
                      : "+" + cash(salary.left)
                    : "",
                  () => visit(salary?.id ?? "", d.salary!),
                )}
              {!events.length && !d.salary && <p>Нет предстоящих платежей</p>}
            </>
          ) : (
            pending.slice(0, 3).map(item)
          )}
          <button className="outline" onClick={() => event()}>
            <Plus size={19} /> Запланировать
          </button>
        </div>
        {!pastMonth && q && (
          <details className="forecast-panel">
            <summary>
              <CalendarDays size={20} />
              {period}
              <b>{cash(q.balance)}</b>
              <ChevronDown size={17} />
            </summary>
            <div>
              {line("На счетах", d.total, () => open("Счета"))}
              {line("Из них в резерве", d.reserve, reserveDetails)}
              {line("Обязательные платежи", q.pending, calc)}
              {line("Доступно сейчас", q.available, calc)}
              {line("Ожидается", q.expected, calc)}
              {line(
                "Бюджет на " + q.days + " " + daysLabel(q.days),
                q.balance,
                calc,
              )}
              {line("Прогноз остатка с резервом", q.projected, calc)}
              <button className="outline" onClick={forecast}>
                По дням <ArrowRight size={16} />
              </button>
            </div>
          </details>
        )}
      </section>
      <div className="monthly">
        <h2>
          За {monthName(d.month).split(" ")[0]}
          <button onClick={() => open("Сверка месяца")}>
            Сверить месяц <ArrowRight size={15} />
          </button>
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
                {line("Аналитика расходов", "", () => open("Отчёты"))}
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
                {accounts.map((a) =>
                  line(
                    a.checked
                      ? a.name + " · сверено " + fmt(a.checked)
                      : a.name,
                    controls.balance(a.id) ??
                      (plan.closed ? "Неизвестно" : "Указать остаток"),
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
                <button className="fund" onClick={reserveDetails}>
                  <span>
                    В резерве<b>{cash(d.reserve)}</b>
                  </span>
                  <ChevronRight size={18} />
                </button>
                {source &&
                  savedBalance != null &&
                  line(
                    controls.acc(source) + " · вне резерва",
                    savedBalance - (d.reserve ?? 0),
                    reserveDetails,
                  )}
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
