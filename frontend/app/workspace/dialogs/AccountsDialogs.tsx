import { Wallet } from "lucide-react";
import React from "react";
import type { DashboardModel } from "../dashboard";
import { fmt } from "../../dates";

export function AccountsDialogs({ model }: { model: DashboardModel }) {
  const {
    modal,
    f,
    busy,
    preview,
    today,
    accounts,
    previewData,
    put,
    open,
    action,
    cash,
    amount,
    acc,
    field,
    primary,
    submit,
    line,
    row,
    resultLines,
    accountEdit,
    reconcileData,
    controls,
  } = model;
  const { d, b } = model;
  return (
    <>
      {" "}
      {modal === "Сверка счетов" && (
        <>
          {field("date", "Дата сверки", "date", true)}
          <p>
            Перепишите полные остатки из банка, включая отложенные деньги.
            Пустые поля оставят счета без изменений.
          </p>
          {accounts.map((a) => field("sum." + a.id, a.name + " ₽"))}
          {field("reserve", "Оставить в резерве ₽")}
          <small>
            Это часть уже указанных денег. Не вычитайте резерв из остатка счёта
            вручную.
          </small>
          {line("Распределено по целям", d.allocated)}
          {preview && (
            <>
              {preview.reviews?.map((r) => (
                <React.Fragment key={r.id}>
                  <h3>{acc(r.id)}</h3>
                  {!!r.rows.length && (
                    <p>Отметьте операции, уже вошедшие в сумму.</p>
                  )}
                  {r.rows.map((t) => (
                    <label key={t.id} className="check">
                      <input
                        type="checkbox"
                        checked={t.included}
                        disabled={busy}
                        onChange={(e) => {
                          const included = {
                            ...f.included,
                            [r.id]: {
                              ...f.included?.[r.id],
                              [t.id]: e.target.checked,
                            },
                          };
                          put("included", included);
                          action(() =>
                            previewData(
                              "reconcile/preview",
                              reconcileData(included),
                            ),
                          );
                        }}
                      />
                      {t.name} · {cash(t.amount)}
                    </label>
                  ))}
                  {line("По записям на момент сверки", cash(r.calculated))}
                  {line("Разница с банком", cash(r.difference))}
                </React.Fragment>
              ))}
              <h3>После сверки</h3>
              {preview.balances?.map((a) => line(acc(a.id), cash(a.balance)))}
              {resultLines(preview)}
            </>
          )}
          {submit(preview ? "Подтвердить сверку" : "Проверить расчёт")}
        </>
      )}
      {modal === "Счета" && (
        <>
          {line("Сверить счета и резерв", d.reserve, () =>
            open("Сверка счетов", {
              date: today,
              reserve: amount(b.reserve),
            }),
          )}
          {accounts.map((a) =>
            row(
              a.id,
              Wallet,
              a.name,
              a.checked ? "Сверка · " + fmt(a.checked) : "Уточнить остаток",
              controls.balance(a.id),
              () => accountEdit(a),
            ),
          )}
          {primary("Добавить счёт", () =>
            open("Счёт", { kind: "cash", date: today }),
          )}
          {line("История импорта", "", () => open("История импорта"))}
        </>
      )}
    </>
  );
}
