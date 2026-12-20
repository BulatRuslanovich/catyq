import { Wallet } from "lucide-react";
import React from "react";
import type { DashboardModel } from "../dashboard";
import { fmt } from "../../dates";
import { BalanceStatus } from "./BalanceStatus";

type Model = Pick<
  DashboardModel,
  | "modal"
  | "busy"
  | "preview"
  | "today"
  | "accounts"
  | "previewData"
  | "action"
  | "resultLines"
  | "accountEdit"
  | "reconcileData"
  | "controls"
  | "d"
  | "b"
  | "fields"
>;

export function AccountsDialogs({ model }: { model: Model }) {
  const {
    modal,
    busy,
    preview,
    today,
    accounts,
    previewData,
    action,
    resultLines,
    accountEdit,
    reconcileData,
    controls,
    d,
    b,
    fields,
  } = model;
  const { open, cash, amount, acc, primary, line, row } = controls;
  const { f, put, field, submit } = fields;
  return (
    <>
      {" "}
      {modal === "Сверка счетов" && (
        <>
          {field("date", "Дата сверки", "date", true)}
          <p>
            Введите полные остатки из банка и сумму наличных на эту дату. Пустые
            поля оставят счета без изменений. Если сравнивать пока не с чем,
            Catyq запомнит первый остаток для следующей сверки.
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
                  {r.calculated != null &&
                    line("По записям на момент сверки", r.calculated)}
                  <BalanceStatus
                    name="Результат"
                    preview
                    difference={r.difference}
                    cash={accounts.find((a) => a.id === r.id)?.kind === "cash"}
                  />
                </React.Fragment>
              ))}
              <h3>После сверки</h3>
              {preview.balances?.map((a) =>
                line(acc(a.id), a.balance ?? "Остаток не указан"),
              )}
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
