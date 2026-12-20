import { Check, ChevronRight } from "lucide-react";
import { ExpenseForm } from "../../ExpenseForm";
import type { DashboardModel } from "../dashboard";
import { types } from "../labels";
import { fmt } from "../../dates";

type Model = Pick<
  DashboardModel,
  | "modal"
  | "preview"
  | "today"
  | "rows"
  | "items"
  | "cats"
  | "manualCategory"
  | "setManualCategory"
  | "recent"
  | "names"
  | "action"
  | "write"
  | "transferOptions"
  | "accountOptions"
  | "missingIncome"
  | "recordItem"
  | "currentItem"
  | "controls"
  | "fields"
  | "d"
>;

export function EntryDialogs({ model }: { model: Model }) {
  const {
    modal,
    preview,
    today,
    rows,
    items,
    cats,
    manualCategory,
    setManualCategory,
    recent,
    names,
    action,
    write,
    transferOptions,
    accountOptions,
    missingIncome,
    recordItem,
    currentItem,
    controls,
    fields,
    d,
  } = model;
  const { cash, amount, primary, line } = controls;
  const { f, put, field, select, toggle, submit } = fields;
  return (
    <>
      {" "}
      {modal === "Операция" && (
        <ExpenseForm
          {...{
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
          }}
        />
      )}
      {modal === "Планирование" && (
        <>
          {f.route && (
            <div className="pair">
              {["close", "cancel"].map((x) => (
                <button
                  type="button"
                  key={x}
                  onClick={() => {
                    if (confirm("Применить ко всем дням маршрута?"))
                      action(() => write("routes/" + f.route + "/" + x));
                  }}
                >
                  {x === "close" ? "Завершить" : "Отменить"} маршрут
                </button>
              ))}
            </div>
          )}
          {f.id &&
            currentItem &&
            (currentItem.left > 0 || missingIncome(currentItem)) && (
              <button
                type="button"
                className="notice"
                onClick={() => recordItem(currentItem)}
              >
                <Check size={18} />
                {f.kind === "income"
                  ? "Подтвердить поступление"
                  : "Записать оплату"}{" "}
                ·{" "}
                {cash(
                  (items.find((i) => i.id === f.id)?.amount || 0) -
                    currentItem.fact,
                )}
                <ChevronRight size={17} />
              </button>
            )}
          {field("name", "Название", "text", true)}
          <details>
            <summary>Автоподбор для выписки</summary>
            {field("merchant", "Точное описание продавца")}
          </details>
          <div className="pair">
            {field("date", "Дата", "date")}
            {select("kind", "Вид", {
              event: "Событие",
              bill: "Платёж",
              income: "Доход",
            })}
          </div>
          {select("account", "Счёт", { "": "Любой", ...accountOptions })}
          {f.kind === "event" && toggle("calc", "Рассчитать поездку")}
          {f.calc ? (
            <>
              <div className="pair">
                {field("km100", "Расстояние, км")}
                {field("liters100", "Расход, л/100 км")}
              </div>
              {toggle("both", "Туда и обратно")}
              {field("price", "Цена литра ₽")}
              {field("extra", "Парковка, дорога и прочее ₽")}
            </>
          ) : (
            field("amount", "Сумма ₽", "text", true)
          )}
          {f.kind === "event" && (
            <>
              {select(
                "category",
                "Категория",
                Object.fromEntries(
                  [...cats.map((c) => c.name), "Прочее"].map((k) => [k, k]),
                ),
              )}
              {select("goal", "Покрытие из ранее накопленного", {
                "": "Без цели",
                ...Object.fromEntries(d.goals.map((g) => [g.id, g.name])),
              })}
              {f.goal && field("funded", "Из цели ₽")}
              {field("cover", "Из лимита ₽")}{" "}
              {preview && (
                <button
                  type="button"
                  onClick={() =>
                    put(
                      "cover",
                      amount(
                        preview.items?.find((i) => i.id === (f.id || "preview"))
                          ?.suggested,
                      ),
                    )
                  }
                >
                  Использовать доступный лимит
                </button>
              )}
              {line(
                "Доступно по категории",
                cats.find((c) => c.name === f.category)?.left || 0,
              )}
            </>
          )}
          {select("status", "Состояние", {
            open: "Запланировано",
            included:
              f.kind === "income"
                ? "Уже входит в остаток"
                : "Уже оплачено до начала учёта",
            draft: "Черновик",
            closed: "Закрыто",
            cancelled: "Отменено",
          })}
          {preview && (
            <div className="result">
              {line(
                "Сумма",
                preview.items?.find((i) => i.id === (f.id || "preview"))
                  ?.amount,
              )}
              {line("Сейчас свободно", d.free)}
              {line("После изменения", preview.free)}
              {line("До конца месяца", preview.forecast)}
              {line("Осталось сегодня", preview.day_budget?.remaining)}
            </div>
          )}
          {f.id &&
            currentItem &&
            (currentItem.left > 0 || missingIncome(currentItem)) && (
              <>
                <details>
                  <summary>Перенести остаток в другой месяц</summary>
                  {field("newDate", "Новая дата", "date")}
                  {primary("Перенести", () =>
                    action(() =>
                      write("plan-items/" + f.id + "/move", {
                        date: f.newDate,
                      }),
                    ),
                  )}
                </details>
                <details>
                  <summary>Связать с операцией</summary>
                  {toggle("finalMatch", "Окончательный расчёт")}
                  {rows
                    .filter(
                      (t) =>
                        !t.item &&
                        (f.kind === "income"
                          ? ["income", "unknown"].includes(t.kind)
                          : t.kind === "expense"),
                    )
                    .map((t) =>
                      line(t.name + " " + fmt(t.date), t.amount, () =>
                        action(() =>
                          write("plan-items/" + f.id + "/match", {
                            transaction: t.id,
                            final_payment: !!f.finalMatch,
                          }),
                        ),
                      ),
                    )}
                </details>
              </>
            )}
          {submit("Сохранить")}
        </>
      )}
    </>
  );
}
