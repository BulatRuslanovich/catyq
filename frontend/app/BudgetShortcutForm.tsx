import type { Controls, Fields } from "./controls";
import type { Preview } from "./models";
import type { Report } from "./schema";
import { ReserveGoals } from "./ReserveGoals";

type Props = {
  modal: string;
  d: Report;
  controls: Controls;
  fields: Fields;
  preview?: Preview;
  savings: Report["book"]["accounts"];
  check: () => void;
  prepay: () => void;
  spend: () => void;
  income: () => void;
};

export function BudgetShortcutForm({
  modal,
  d,
  controls,
  fields,
  preview,
  savings,
  check,
  prepay,
  spend,
  income,
}: Props) {
  const { open, line, cash, fmt, amount, balance } = controls;
  const { f, field, select, toggle, submit } = fields;
  const b = d.book;
  const today = d.server_date;
  const reserve = d.reserve ?? 0;
  const source = b.reserve_account || "";
  const credit = modal === "Досрочное погашение",
    withdrawal = credit || modal === "Расход из резерва",
    pay = modal === "Ближайшая зарплата",
    saving = modal === "Мой резерв";
  const currentBalance = balance(f.account || "");
  const q = preview?.day_budget;
  const existing = withdrawal
    ? d.rows.filter(
        (t) =>
          t.kind === "expense" &&
          !t.item &&
          !t.parts?.length &&
          !t.goal &&
          !t.funded &&
          !t.from_reserve &&
          t.date <= today,
      )
    : [];
  return (
    <div className="basics">
      {saving ? (
        <>
          <p>
            Укажите, сколько <b>всего отложено</b>. Это часть денег на счёте,
            которую мы исключим из повседневных трат.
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
          {field("reserve", "Весь резерв ₽", "text", true, "0")}
          <small>
            Если было 50 000 ₽ и отложили ещё 5 000 ₽, укажите 55 000 ₽. Резерв
            сохраняется между месяцами.
          </small>
          <ReserveGoals d={d} fields={fields} controls={controls} />
          {!preview &&
            reserve > 0 &&
            !f.reserveGoals &&
            f.reserve === amount(reserve) &&
            f.account === source && (
              <>
                {line("Расход из резерва", "", spend)}
                {line("Досрочное погашение", "Из резерва", prepay)}
              </>
            )}
          {!preview && line("Сверить остатки с банком", "", check)}
        </>
      ) : withdrawal ? (
        <>
          <p>
            {credit
              ? "Только для уже списанного досрочного взноса. Обычный платёж останется в плане."
              : "Для покупки или непредвиденных расходов. Сумма уменьшит резерв и не войдёт в повседневные траты."}
          </p>
          {line("В резерве", reserve)}
          {f.undo ? (
            <p>
              Списание останется в операциях как обычный расход. Сумма вернётся
              в резерв.
            </p>
          ) : (
            <>
              {!!d.allocated &&
                select("goal", "Из какой части резерва", {
                  "": "Без назначения · " + cash(Math.max(0, d.unassigned)),
                  ...Object.fromEntries(
                    d.goals
                      .filter((g) => g.balance > 0)
                      .map((g) => [g.id, g.name + " · " + cash(g.balance)]),
                  ),
                })}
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
                  {!credit &&
                    field(
                      "name",
                      "На что потратили",
                      "text",
                      true,
                      "Например, ремонт",
                    )}
                  {field(
                    "amount",
                    credit ? "Досрочный взнос ₽" : "Сумма расхода ₽",
                    "text",
                    true,
                  )}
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
          {credit && (
            <p>
              После перерасчёта обновите остаток долга и график в «Цели →
              Автокредит» по данным банка.
            </p>
          )}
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
          {(saving || withdrawal) && line("В резерве", preview.reserve)}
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
          {withdrawal && line("На всех счетах", preview.total)}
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
            : withdrawal
              ? f.undo
                ? "Вернуть в резерв"
                : credit
                  ? "Подтвердить погашение"
                  : "Подтвердить расход"
              : "Добавить в план",
      )}
    </div>
  );
}
