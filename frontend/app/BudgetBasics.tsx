import {
  Banknote,
  CalendarDays,
  ChevronRight,
  CircleHelp,
  PiggyBank,
} from "lucide-react";
import type { Report, Row } from "./schema";
import type { Controls, Fields } from "./controls";
import type { Draft, Preview } from "./models";
import { cents } from "./money";

export const shortcuts = [
  "Резерв на кредит",
  "Ближайшая зарплата",
  "Новый платёж",
  "Досрочное погашение",
];
export function guidedData(modal: string, f: Draft) {
  if (modal === "Резерв на кредит") {
    const reserve = cents(f.reserve);
    if (reserve < 0) throw Error("Резерв не может быть отрицательным");
    return {
      path: "reconcile",
      data: { reserve, reserve_account: f.account || "" },
    };
  }
  if (modal === "Досрочное погашение" && f.original)
    return {
      path: "loan-payment",
      data: { existing: f.original, undo: !!f.undo },
    };
  const amount = cents(f.amount);
  if (amount <= 0) throw Error("Введите сумму больше нуля");
  if (modal === "Досрочное погашение")
    return {
      path: "loan-payment",
      data: {
        amount,
        account: f.account,
        date: f.date,
        included: !!f.alreadyIncluded,
      },
    };
  return {
    path: "events",
    data: {
      quick_plan: modal === "Новый платёж" ? "bill" : "salary",
      name: f.name?.trim(),
      date: f.date,
      amount,
    },
  };
}
export function BudgetLinks({
  d,
  controls,
}: {
  d: Report;
  controls: Controls;
}) {
  const { open, amount } = controls;
  return (
    <div className="budget-links">
      <button type="button" onClick={() => open("Как вести бюджет")}>
        <CircleHelp size={17} />
        Как вести бюджет
        <ChevronRight size={16} />
      </button>
      <div>
        <button
          type="button"
          onClick={() =>
            open("Резерв на кредит", {
              account: d.book.reserve_account || "",
              reserve: amount(d.reserve),
            })
          }
        >
          <PiggyBank />
          Резерв
        </button>
        <button
          type="button"
          onClick={() => open(d.salary ? "Моя зарплата" : "Ближайшая зарплата")}
        >
          <Banknote />
          Зарплата
        </button>
        <button type="button" onClick={() => open("Мои платежи")}>
          <CalendarDays />
          Платежи
        </button>
      </div>
    </div>
  );
}
export function Breakdown({ d, controls }: { d: Report; controls: Controls }) {
  const q = d.day_budget;
  const { cash, fmt, line } = controls;
  if (!q) return <p>Сначала укажите полный остаток хотя бы одного счёта.</p>;
  return (
    <div className="money-math">
      <strong>
        {d.salary ? "До зарплаты " + fmt(d.salary) : "До конца месяца"}
      </strong>
      {line("На всех известных счетах", d.total)}
      {line("Минус резерв", -(d.reserve || 0))}
      {line("Минус платежи по " + fmt(q.end), -q.pending)}
      {q.expected !== 0 &&
        line("Плюс поступления до этой даты", "+" + cash(q.expected))}
      {line("Остаток на " + q.days + " дн.", q.balance)}
      <p>
        {q.spent !== 0 && (
          <>
            К остатку прибавили сегодняшние повседневные траты, чтобы получить
            бюджет на начало дня.{" "}
          </>
        )}
        {cash(q.opening)} ÷ {q.days} = {cash(q.guide)} в день
        {q.opening < 0 ? " (денег не хватает)" : ""}.
        {q.limit < q.guide && (
          <>
            {" "}
            Снизили до {cash(q.limit)}, чтобы хватило на ближайшие платежи до
            поступлений.
          </>
        )}
      </p>
      {q.spent !== 0 && line("Из лимита уже потрачено", q.spent)}
      {line("Можно потратить сегодня", q.remaining)}
    </div>
  );
}
type Props = {
  modal: string;
  d: Report;
  controls: Controls;
  fields: Fields;
  preview?: Preview;
  tx: (r?: Partial<Row>) => void;
  visit: (id: string, date: string) => void;
  plan: () => void;
  loan: () => void;
  card: string;
};
export function BudgetBasics({
  modal,
  d,
  controls,
  fields,
  preview,
  tx,
  visit,
  plan,
  loan,
  card,
}: Props) {
  const { open, line, cash, fmt, amount, primary, balance } = controls;
  const { f, field, select, toggle, submit } = fields;
  const b = d.book,
    today = d.server_date;
  const savings = b.accounts.filter((a) => a.kind === "saving");
  const reserve = d.reserve ?? 0;
  const source = b.reserve_account || "";
  const paymentCard =
    b.accounts.find((a) => a.kind === "card" && a.id === card) ??
    b.accounts.find((a) => a.kind === "card");
  const editReserve = () =>
    open("Резерв на кредит", { reserve: amount(reserve), account: source });
  const prepay = () =>
    open("Досрочное погашение", {
      date: today,
      account: source || savings[0]?.id || b.accounts[0].id,
    });
  const check = () =>
    open("Сверка счетов", { date: today, reserve: amount(reserve) });
  const nextPay = d.items.find(
    (i) =>
      i.kind === "income" &&
      i.date === d.salary &&
      i.left > 0 &&
      /^(salary|advance)(@|$)/.test(i.id),
  );
  const salary = () => open(d.salary ? "Моя зарплата" : "Ближайшая зарплата");
  const income = () => tx({ kind: "income", category: "Доход" });
  if (modal === "Как вести бюджет")
    return (
      <div className="basics">
        <h3>1. Сколько денег есть сейчас?</h3>
        <p>
          Сверьте с банком полные остатки карты и накопительного счёта. Если
          зарплата уже в них, ещё раз её не добавляйте.
        </p>
        {line("Сверить счета", d.total, check)}
        {!savings.length &&
          line("Добавить накопительный счёт", "", () =>
            open("Счёт", {
              kind: "saving",
              current_balance: true,
              name: "Накопительный счёт",
              date: today,
            }),
          )}
        <h3>2. Сколько отложено на кредит?</h3>
        <p>
          Резерв — часть этих денег для досрочного взноса. Обычный платёж по
          графику укажите отдельно.
        </p>
        {line("Резерв на кредит", reserve, editReserve)}
        <h3>3. Когда ждать зарплату?</h3>
        <p>Делим деньги на дни до выплаты. Саму зарплату пока не прибавляем.</p>
        {line(
          "Ближайшая зарплата",
          d.salary ? fmt(d.salary) : "Указать",
          salary,
        )}
        <h3>4. Что ещё предстоит оплатить?</h3>
        <p>
          Укажите, что ещё предстоит оплатить. После списания откройте расход из
          выписки и выберите «Связать с планом». Если выписки нет, запишите
          оплату из самого платежа.
        </p>
        {line("Мои платежи", d.day_budget?.pending ?? "", () =>
          open("Мои платежи"),
        )}
        <Breakdown d={d} controls={controls} />
        <h3>Как учесть покупки по карте?</h3>
        {paymentCard && (
          <>
            <p>
              Загрузите выписку карты. У пополнений со своего счёта выберите «С
              накопительного». Покупки попадут в расходы сами.
            </p>
            {line("Загрузить выписку", paymentCard.name, () =>
              open("Выписка", {
                account: paymentCard.id,
                ...b.profiles?.[paymentCard.id + ":Основной"],
              }),
            )}
            {savings.length > 0 && (
              <>
                <p>
                  Например, перевели 3 000 ₽ на карту и купили продукты на 800
                  ₽. На жизнь осталось на 800 ₽ меньше. Резерв тот же.
                </p>
                <small>
                  Если записали вручную, при совпадении в выписке выберите
                  «Оставить существующую».
                </small>
                {line("С накопительного на карту", "Вручную", () =>
                  open("Операция", {
                    date: today,
                    kind: "transfer",
                    account: paymentCard.id,
                    peer: source || savings[0].id,
                    incoming: true,
                    category: "Перевод",
                    name: "С накопительного на карту",
                  }),
                )}
              </>
            )}
          </>
        )}
        <h3>Записать вручную</h3>
        {line("Записать покупку", "Расход", () => tx())}
        {line("Поступление вне плана", "Доход", income)}
        {line("Между своими счетами", "Перевод", () =>
          tx({ kind: "transfer", category: "Перевод" }),
        )}
        {reserve > 0 && line("Досрочное погашение", "Из резерва", prepay)}
      </div>
    );
  if (modal === "Моя зарплата")
    return (
      <div className="basics">
        <p>
          Считаем, сколько можно тратить до {fmt(d.salary)}. Эту выплату ещё не
          прибавили к деньгам на счетах.
        </p>
        {d.salary &&
          line("Открыть выплату", fmt(d.salary), () =>
            visit(nextPay?.id ?? "", d.salary!),
          )}
        <p>
          Когда деньги придут, откройте выплату в плане и нажмите «Подтвердить
          поступление». Если деньги уже в выписке, свяжите с планом существующую
          операцию.
        </p>
        {line("Настроить ежемесячные выплаты", "", plan)}
      </div>
    );
  if (modal === "Мои платежи")
    return (
      <div className="basics">
        <p>
          Добавьте только то, что ещё не оплачено. Запланированное до зарплаты
          уже вычтено из дневного бюджета.
        </p>
        {d.items
          .filter((i) => i.kind !== "income" && i.left > 0)
          .map((i) => (
            <div key={i.id}>
              {line(i.name + " · " + fmt(i.date), i.left, () =>
                visit(i.id, i.date || today),
              )}
            </div>
          ))}
        {d.upcoming
          ?.filter((i) => !i.date.startsWith(d.month))
          .map((i) => (
            <div key={i.id + i.date}>
              {line(i.name + " · " + fmt(i.date), i.left, () =>
                visit(i.id, i.date),
              )}
            </div>
          ))}
        {primary("Добавить платёж", () =>
          open("Новый платёж", { date: today }),
        )}
        <p>
          Для ежемесячного взноса укажите сумму по графику банка. Досрочный
          взнос из резерва записывается отдельно после списания.
        </p>
        {line("График автокредита", "", loan)}
        {reserve > 0 && line("Досрочное погашение", "Из резерва", prepay)}
      </div>
    );
  if (!shortcuts.includes(modal)) return null;
  const credit = modal === "Досрочное погашение",
    pay = modal === "Ближайшая зарплата",
    saving = modal === "Резерв на кредит";
  const currentBalance = balance(f.account || "");
  const q = preview?.day_budget;
  const existing = d.rows.filter(
    (t) =>
      t.kind === "expense" &&
      !t.item &&
      !t.parts?.length &&
      !t.goal &&
      !t.funded &&
      !t.from_reserve &&
      t.date <= today,
  );
  return (
    <div className="basics">
      {saving ? (
        <>
          <p>
            Укажите, сколько <b>уже отложено</b> на досрочное погашение. Это
            часть остатка, деньги никуда не переводятся.
          </p>
          {savings.length
            ? select("account", "Где лежит резерв", {
                "": "Без привязки",
                ...Object.fromEntries(savings.map((a) => [a.id, a.name])),
              })
            : line("Добавить накопительный счёт", "", () =>
                open("Счёт", {
                  kind: "saving",
                  current_balance: true,
                  name: "Накопительный счёт",
                  date: today,
                }),
              )}
          {f.account &&
            line("Полный остаток счёта", currentBalance ?? "Не указан", check)}
          {!preview &&
            source &&
            f.account === source &&
            currentBalance != null &&
            line("На счёте вне резерва", currentBalance - reserve)}
          {field("reserve", "Весь резерв на кредит ₽", "text", true, "0")}
          <p>
            Например, из 80 000 ₽ на счёте отложено 50 000 ₽. Введите 50 000.
            Если отложили ещё 5 000 ₽, замените сумму на 55 000 ₽.
          </p>
          <small>
            Обычные взносы по графику сюда не включайте. Резерв сохраняется
            между месяцами. Чтобы снять ограничение, введите 0.
          </small>
          {!!d.allocated && (
            <p>
              Из общего резерва уже распределено по целям {cash(d.allocated)}.
              Проверьте, что эти деньги свободны для кредита.
            </p>
          )}
          {!preview &&
            reserve > 0 &&
            line("Досрочное погашение", "Из резерва", prepay)}
          {!preview && line("Сверить остатки с банком", "", check)}
        </>
      ) : credit ? (
        <>
          <p>
            Только для уже списанного досрочного взноса. Он уменьшит резерв и не
            затронет обычный платёж по графику.
          </p>
          {line("В резерве", reserve)}
          {f.undo ? (
            <p>
              Списание останется в операциях как обычный расход. Сумма вернётся
              в резерв.
            </p>
          ) : (
            <>
              {existing.length > 0 &&
                select("original", "Есть ли списание в операциях?", {
                  "": "Нет, записать новое",
                  ...Object.fromEntries(
                    existing.map((t) => [
                      t.id,
                      fmt(t.date) + " · " + t.name + " · " + cash(-t.amount),
                    ]),
                  ),
                })}
              {f.original ? (
                <p>Повторного списания со счёта не будет.</p>
              ) : (
                <>
                  {select(
                    "account",
                    "С какого счёта списал банк",
                    Object.fromEntries(b.accounts.map((a) => [a.id, a.name])),
                  )}
                  {field("amount", "Досрочный взнос ₽", "text", true)}
                  {field("date", "Дата списания", "date", true)}
                  {b.accounts.some(
                    (a) =>
                      a.id === f.account &&
                      a.checked &&
                      f.date &&
                      a.checked >= f.date,
                  ) &&
                    toggle(
                      "alreadyIncluded",
                      "Списание уже вошло в остаток при сверке",
                    )}
                </>
              )}
            </>
          )}
          <p>
            После перерасчёта обновите остаток долга и график в «Цели →
            Автокредит» по данным банка.
          </p>
        </>
      ) : (
        <>
          <p>
            {pay
              ? "Укажите только ближайшую выплату на руки. Считаем до дня перед зарплатой. Деньги ещё не поступили, поэтому остаток на счёте не изменится."
              : "Например, квартплата или обычный взнос по кредиту. Сумма заранее исключается из трат, если платёж попадает в расчётный период."}
          </p>
          {!pay &&
            field(
              "name",
              "Что нужно оплатить",
              "text",
              true,
              "Например, аренда",
            )}
          {field(
            "amount",
            pay ? "Сколько придёт ₽" : "Сумма платежа ₽",
            "text",
            true,
          )}
          {field(
            "date",
            pay ? "Когда придёт зарплата" : "Когда оплатить",
            "date",
            true,
          )}
          <small>
            Только один раз. Для повторений откройте «Ещё → Шаблон месяца».
          </small>
          {pay && !preview && line("Деньги уже пришли", "Доход", income)}
        </>
      )}
      {preview && (
        <div className="money-math" role="status">
          <strong>После сохранения</strong>
          {(saving || credit) && line("В резерве", preview.reserve)}
          {saving &&
            f.account &&
            currentBalance != null &&
            line(
              "На счёте вне резерва",
              currentBalance - (preview.reserve ?? 0),
            )}
          {saving &&
            f.account &&
            currentBalance != null &&
            currentBalance < (preview.reserve ?? 0) && (
              <p>
                На этом счёте меньше денег, чем в резерве. Проверьте остаток.
              </p>
            )}
          {credit && line("На всех счетах", preview.total)}
          {q ? (
            <>
              {line("Платежи по " + fmt(q.end), q.pending)}
              {line("Можно потратить сегодня", q.remaining)}
              <small>
                Сейчас {cash(d.day_budget?.remaining)}. Расчёт на {q.days} дн.
              </small>
            </>
          ) : (
            <p>Для лимита укажите остатки на счетах.</p>
          )}
        </div>
      )}
      {submit(
        !preview
          ? "Посмотреть расчёт"
          : saving
            ? "Сохранить резерв"
            : credit
              ? f.undo
                ? "Вернуть в резерв"
                : "Подтвердить погашение"
              : "Добавить в план",
      )}
    </div>
  );
}
