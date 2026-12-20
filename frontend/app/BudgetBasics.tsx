import type { Controls, Fields } from "./controls";
import type { Preview } from "./models";
import type { Report, Row } from "./schema";
import { Breakdown } from "./BudgetLinks";
import { shortcuts } from "./budgetRequests";
import { BudgetShortcutForm } from "./BudgetShortcutForm";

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
  const { open, line, fmt, amount, primary } = controls;
  const b = d.book,
    today = d.server_date;
  const savings = b.accounts.filter((a) => a.kind === "saving");
  const reserve = d.reserve ?? 0;
  const source = b.reserve_account || "";
  const paymentCard =
    b.accounts.find((a) => a.kind === "card" && a.id === card) ??
    b.accounts.find((a) => a.kind === "card");

  const editReserve = () =>
    open("Мой резерв", { reserve: amount(reserve), account: source });

  const prepay = () =>
    open("Досрочное погашение", {
      date: today,
      account: source || savings[0]?.id || b.accounts[0].id,
    });

  const spend = () =>
    open("Расход из резерва", {
      date: today,
      account: paymentCard?.id || source || b.accounts[0].id,
    });

  const check = () =>
    open("Сверка счетов", { date: today, reserve: amount(reserve) });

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
        <h3>2. Сколько денег отложено?</h3>
        <p>
          В резерве можно держать подушку, копить на покупку или досрочное
          погашение. Эту сумму исключим из дневного бюджета один раз.
        </p>
        {line("Мой резерв", reserve, editReserve)}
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
        {reserve > 0 && line("Расход из резерва", "", spend)}
      </div>
    );
  if (modal === "Моя зарплата") {
    const nextPay = d.items.find(
      (i) =>
        i.kind === "income" &&
        i.date === d.salary &&
        i.left > 0 &&
        /^(salary|advance)(@|$)/.test(i.id),
    );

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
  }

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

  return (
    <BudgetShortcutForm
      modal={modal}
      d={d}
      controls={controls}
      fields={fields}
      preview={preview}
      savings={savings}
      check={check}
      prepay={prepay}
      spend={spend}
      income={income}
    />
  );
}
