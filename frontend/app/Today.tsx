import { Landscape, weather } from "./Landscape";
import { WeekAhead } from "./WeekAhead";
import {
  ArrowRight,
  Banknote,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Info,
  PiggyBank,
  Plus,
  ShoppingBasket,
  Wallet,
} from "lucide-react";
import { BudgetLinks } from "./BudgetLinks";
import type { Controls } from "./controls";
import { MascotStatus } from "./MascotStatus";
import { dayStatus } from "./dayStatus";
import { loanReserve } from "./money";
import type { Account, Category, Item, Plan, Report } from "./schema";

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
  reaction: number | undefined;
  items: Item[];
  event: (i?: Partial<Item>) => void;
  nav: (i: number) => void;
  pending: Item[];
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
  gallery,
  moods,
  mood,
  reaction,
  items,
  event,
  nav,
  pending,
  editPlan,
  plan,
  cats,
  category,
  accounts,
  accountEdit,
  listing,
  controls,
}: Props) {
  const { cash, fmt, open, line, monthName } = controls;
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
  const scene = weather(d.server_date, d.hour);
  const payment = (
    id: string,
    name: string,
    date: string,
    value: number | undefined,
    onClick: () => void,
    detail?: string,
  ) => (
    <button className="row payment" key={id + date} onClick={onClick}>
      {date && (
        <time dateTime={date}>
          <span>{Number(date.slice(8))}</span>
          {fmt(date, { month: "short" }).replace(".", "")}
        </time>
      )}
      <div>
        <strong>{name}</strong>
        <small>
          {detail || (date ? fmt(date, { weekday: "long" }) : "Без даты")}
        </small>
      </div>
      {value != null && (
        <b className={!hidden && value > 0 ? "incoming" : ""}>
          {value > 0 && !hidden ? "+" : ""}
          {cash(value)}
        </b>
      )}
    </button>
  );
  const status = q && !hidden && !pastMonth ? dayStatus(q, d.shortage) : null;
  const gap = status?.gap;
  // Older servers used the worried scene for every overrun.
  const sceneMood = mood === 4 && status && !gap ? 3 : mood;
  const showMeter = q && (q.limit > 0 || q.spent !== 0 || !gap);
  const active = currentMonth && !d.stale && !plan.closed;
  const showStatus =
    active && motion !== "hide" && reaction == null && mood !== 6;
  const caption = showStatus && status ? status.label : moods[sceneMood];
  return (
    <div className="grid home">
      <section className="overview">
        <div className="day-card" data-time={scene.time}>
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
                  fontSize: `min(var(--headline-max), ${Math.min(37, 164 / headline.length)}cqi)`,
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
              data-scene={art ? sceneMood : undefined}
              onClick={gallery}
              aria-label={hidden ? "Маскот" : caption}
            >
              {art ? (
                <img key={sceneMood} alt="" src={"/m" + sceneMood + ".webp"} />
              ) : (
                <Landscape mood={sceneMood} {...scene} />
              )}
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
          {gap && (
            <button className="shortfall notice" onClick={forecast}>
              <CircleAlert size={20} />
              <span>
                <b>{status?.label}</b>
                {fmt(gap.date)} не хватит {cash(gap.amount)} даже без новых
                покупок. Проверить платежи
              </span>
              <ChevronRight size={17} />
            </button>
          )}
          {currentMonth && (
            <MascotStatus
              d={d}
              status={caption}
              hidden={hidden || motion === "hide"}
              controls={controls}
            />
          )}
          {!pastMonth && q && (
            <>
              <div
                className={
                  "budget-strip" + (q.balance < 0 && !hidden ? " deficit" : "")
                }
                role="group"
                aria-label="Счета и бюджет"
              >
                {line("На картах", d.card, () => open("Счета"))}
                {line("На накопительных", d.capital, () => open("Счета"))}
                {line("Резерв на кредит", loanReserve(d.goals), reserveDetails)}
                {line("Обязательные платежи", q.pending, calc)}
                {(!gap || q.balance !== -gap.amount) &&
                  line(
                    d.salary
                      ? "Доступно до зарплаты"
                      : "Доступно до конца месяца",
                    q.balance,
                    calc,
                  )}
              </div>
              {showMeter && (
                <button
                  className="day-meter"
                  onClick={calc}
                  data-state={status?.state}
                >
                  <span>
                    Потрачено <b>{cash(q.spent)}</b> из <b>{cash(q.limit)}</b>
                  </span>
                  {!hidden && (
                    <>
                      <b>{q.usage}%</b>
                      <span className="day-track" aria-hidden>
                        <i style={{ width: q.usage + "%" }} />
                      </span>
                      {status && !gap && !showStatus && active && (
                        <strong>{status.label}</strong>
                      )}
                      {q.over > 0 && (
                        <span className="day-summary">
                          Сегодня потрачено на {cash(q.over)} больше плана.
                          {status?.tomorrow && (
                            <>
                              <b>{status.tomorrow}</b>
                              {!d.stale &&
                                !d.unknown_accounts &&
                                q.pending > 0 &&
                                "По прогнозу на обязательные платежи хватит."}
                            </>
                          )}
                        </span>
                      )}
                    </>
                  )}
                </button>
              )}
            </>
          )}
        </div>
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
        {currentMonth && !pastMonth && (
          <WeekAhead
            today={d.server_date}
            items={items}
            events={events}
            salary={d.salary}
            onChoose={(date) => visit("", date)}
          />
        )}
        <div className="payments">
          {q && !pastMonth ? (
            <>
              {events.slice(0, 4).map((e) => {
                const local = items.find(
                  (i) => i.id === e.id && e.date.startsWith(d.month),
                );
                return payment(
                  e.id,
                  e.name,
                  e.date,
                  e.amount,
                  () => (local ? event(local) : visit(e.id, e.date)),
                  local?.overdue
                    ? "Просрочено"
                    : local?.fact
                      ? "Оплачено " + cash(local.fact)
                      : undefined,
                );
              })}
              {d.salary &&
                payment("next-payday", "Зарплата", d.salary, salary?.left, () =>
                  visit(salary?.id ?? "", d.salary!),
                )}
              {!events.length && !d.salary && <p>Нет предстоящих платежей</p>}
            </>
          ) : (
            pending
              .slice(0, 3)
              .map((i) =>
                payment(
                  i.id,
                  i.name,
                  i.date ?? "",
                  -i.left,
                  () => event(i),
                  i.overdue ? "Просрочено" : undefined,
                ),
              )
          )}
          <button className="outline" onClick={() => event()}>
            <Plus size={19} /> Запланировать
          </button>
        </div>
        {!pastMonth && q && (
          <details className="forecast-panel">
            <summary>
              <CalendarDays size={20} />
              {d.salary ? "Прогноз до зарплаты" : "Прогноз до конца месяца"}
              <b>
                {q.days} {daysLabel(q.days)}
              </b>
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
      {currentMonth && !d.plan.closed && (
        <BudgetLinks d={d} controls={controls} />
      )}
    </div>
  );
}
