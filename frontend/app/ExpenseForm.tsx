import type { Report, Item, Category, Row } from "./schema";
import type { Controls, Fields } from "./controls";

type Props = {
  setManualCategory: React.Dispatch<React.SetStateAction<boolean>>;
  types: Record<string, string>;
  manualCategory: boolean;
  today: string;
  items: Item[];
  accountOptions: { [k: string]: string };
  rows: Row[];
  transferOptions: Row[];
  action: (fn: () => Promise<unknown>) => Promise<void>;
  write: (path: string, data?: unknown, method?: string) => Promise<void>;
  d: Report;
  cats: Category[];
  recent: string[];
  names: string[];
  fields: Fields;
  controls: Controls;
};

export function ExpenseForm({
  setManualCategory,
  types,
  manualCategory,
  today,
  items,
  accountOptions,
  rows,
  transferOptions,
  action,
  write,
  d,
  cats,
  recent,
  names,
  fields,
  controls,
}: Props) {
  const { buttons, fmt, acc, cash, line } = controls;
  const { f, form, field, put, select, toggle, submit } = fields;
  const compactExpense = f.kind === "expense" && !f.id;
  const recentCategories =
    f.kind !== "expense"
      ? []
      : [
          ...new Set<string>([
            ...recent,
            ...cats.map((c) => c.name),
            "Быт",
            "Развлечения",
            ...names,
          ]),
        ]
          .filter((k) => names.includes(k))
          .slice(0, 4);
  const quickCategories = compactExpense && recentCategories.length > 0;
  const customCategory =
    manualCategory || !recentCategories.includes(f.category ?? "");
  const dateAndAccount = (
    <div className="pair">
      {field("date", "Дата", "date", true)}
      {select(
        "account",
        f.kind === "transfer"
          ? f.incoming
            ? "Куда пришли"
            : "Откуда перевели"
          : "Счёт",
        accountOptions,
      )}
    </div>
  );
  const planLink =
    ["expense", "income"].includes(f.kind ?? "") &&
    select("itemId", "Связать с планом", {
      "": "Без привязки",
      ...Object.fromEntries(
        items
          .filter((i) => (i.kind === "income") === (f.kind === "income"))
          .map((i) => [i.id, i.name]),
      ),
    });
  const notes = (
    <div className="fields">
      {field("name", "Описание")}
      {field("note", "Комментарий")}
    </div>
  );
  return (
    <>
      {buttons(
        {
          expense: "Расход",
          income: "Доход",
          transfer: "Перевод",
          refund: "Возврат",
        },
        f.kind,
        (kind) => {
          if (kind === f.kind) return;
          setManualCategory(false);
          form({
            ...f,
            kind,
            category:
              kind === "expense"
                ? names.includes("Продукты")
                  ? "Продукты"
                  : names[0] || ""
                : types[kind],
            itemId: "",
            final_payment: false,
            original: "",
            peer: "",
            split: false,
            parts: [],
            funded: "",
            goal: "",
          });
        },
      )}
      {f.kind === "unknown" &&
        f.incoming &&
        d.book.accounts
          .filter(
            (a) =>
              a.kind === "saving" &&
              a.id !== f.account &&
              !transferOptions.some((t) => t.account === a.id),
          )
          .map((a) => (
            <div className="basics" key={a.id}>
              {line("С накопительного", a.name, () =>
                form({
                  ...f,
                  kind: "transfer",
                  category: "Перевод",
                  peer: a.id,
                }),
              )}
            </div>
          ))}
      {f.id &&
        f.kind === "expense" &&
        !f.from_reserve &&
        !f.goal &&
        !f.itemId &&
        !f.parts?.length &&
        (d.reserve ?? 0) > 0 &&
        d.month === today.slice(0, 7) &&
        !d.plan.closed &&
        line("Оплатить из резерва", "", () =>
          controls.open("Расход из резерва", {
            original: f.id,
            date: today,
            account: f.account,
          }),
        )}
      {f.from_reserve === true && (
        <div className="basics">
          <p>
            Этот расход уже уменьшил резерв и не входит в повседневные траты.
          </p>
          {d.month === d.server_date.slice(0, 7) &&
            !d.plan.closed &&
            line("Отменить списание из резерва", "", () =>
              controls.open("Расход из резерва", {
                original: f.id,
                undo: true,
              }),
            )}
        </div>
      )}
      <div className="amount">
        {field("amount", "Сумма ₽", "text", true, "0,00")}
      </div>
      {!f.id && (
        <small className="input-tip">
          {f.itemId
            ? "Уже связано с планом. Вторую операцию добавлять не нужно."
            : f.kind === "expense"
              ? "Введите сумму без минуса. Оплату по плану свяжите с платежом ниже."
              : f.kind === "income"
                ? "Только уже поступившие деньги. Запланированный доход свяжите с планом."
                : f.kind === "transfer"
                  ? "Выберите счёт списания и счёт зачисления. Это не расход."
                  : "Выберите покупку, за которую вернулись деньги."}
        </small>
      )}
      {f.kind === "expense" && (
        <>
          {quickCategories ? (
            <div className="category-title">Категория</div>
          ) : (
            field("category", "Категория", "text", true)
          )}
          <div
            className="chips"
            role="group"
            aria-label="Быстрый выбор категории"
          >
            {recentCategories.map((k) => (
              <button
                aria-pressed={k === f.category && !manualCategory}
                key={k}
                type="button"
                onClick={() => {
                  setManualCategory(false);
                  put("category", k);
                }}
              >
                {k}
              </button>
            ))}
            {quickCategories && (
              <button
                type="button"
                aria-pressed={customCategory}
                onClick={() => {
                  if (!customCategory) {
                    setManualCategory(true);
                    put("category", "");
                  }
                }}
              >
                Другая
              </button>
            )}
          </div>
          {quickCategories &&
            customCategory &&
            field("category", "Название категории", "text", true)}
        </>
      )}
      {compactExpense ? (
        <details className="purchase-options" key={f.kind}>
          <summary>
            <span>
              {f.date === today ? "Сегодня" : fmt(f.date)} · {acc(f.account)}
              <small>
                {f.itemId
                  ? items.find((i) => i.id === f.itemId)?.name
                  : f.name || "Дата, счёт, план и описание"}
              </small>
            </span>
          </summary>
          {dateAndAccount}
          {planLink}
          {notes}
        </details>
      ) : (
        dateAndAccount
      )}
      {f.kind === "transfer" && (
        <>
          {select("peer", f.incoming ? "Откуда перевели" : "Куда перевели", {
            "": "Одна сторона",
            ...accountOptions,
          })}
          {toggle("incoming", "Входящий перевод")}
        </>
      )}
      {f.kind === "refund" && (
        <>
          {select("original", "Покупка", {
            "": "Выберите покупку",
            ...Object.fromEntries(
              rows
                .filter((t) => t.kind === "expense")
                .map((t) => [t.id, t.name + " " + cash(t.amount)]),
            ),
          })}
          {field("original", "ID покупки в другом месяце")}
        </>
      )}
      {!compactExpense && planLink}
      {f.id && transferOptions.length > 0 && (
        <details>
          <summary>Возможные переводы между счетами</summary>
          {transferOptions.map((t) =>
            line(
              acc(t.account) + " · " + fmt(t.date) + " · " + t.name,
              t.amount,
              () =>
                action(() =>
                  write("transfers/link", {
                    first: f.id,
                    second: t.id,
                  }),
                ),
            ),
          )}
        </details>
      )}
      {!compactExpense && (
        <details open={!!f.id}>
          <summary>Описание и комментарий</summary>
          {notes}
        </details>
      )}
      {f.kind === "expense" && !f.from_reserve && (
        <>
          <details>
            <summary>Чек и накопления</summary>
            {toggle("split", "Разделить чек")}
            {f.split ? (
              <>
                {field("first", "Первая часть ₽", "text", true)}
                {field("second", "Категория остатка", "text", true)}
              </>
            ) : (
              <>
                {select("goal", "Источник", {
                  "": "Текущий бюджет",
                  ...Object.fromEntries(d.goals.map((g) => [g.id, g.name])),
                })}
                {f.goal && field("funded", "Из ранее накопленного ₽")}
              </>
            )}
          </details>
        </>
      )}
      {f.id && (
        <details>
          <summary>Сведения и удаление</summary>
          <p className="identifier">ID · {f.id}</p>
          {line("Удалить операцию", "", () => {
            if (confirm("Удалить операцию?"))
              action(() =>
                write("transactions/" + f.id, { id: f.id }, "DELETE"),
              );
          })}
        </details>
      )}
      {f.itemId &&
        !f.split &&
        toggle("final_payment", "Закрыть платёж по факту и освободить остаток")}
      {!f.id &&
        d.book.accounts.some(
          (a) => a.id === f.account && a.checked === f.date,
        ) && (
          <>
            {toggle("alreadyIncluded", "Уже входит в остаток на дату сверки")}
            <small className="input-tip">
              Отметьте, если банк уже учёл эту операцию в сумме, которую вы
              ввели при сверке. Тогда остаток не изменится повторно.
            </small>
          </>
        )}
      {submit(compactExpense ? "Добавить расход" : "Сохранить")}
    </>
  );
}
