import { BalanceHistory, historyTitle } from "../../BalanceHistory";
import { UndoDetails, undoTitle } from "../../More";
import type { DashboardModel } from "../dashboard";

type Model = Pick<
  DashboardModel,
  "modal" | "journal" | "controls" | "d" | "fields"
>;

export function HistoryDialogs({ model }: { model: Model }) {
  const { modal, journal, controls, d, fields } = model;
  const { cash, line } = controls;
  const { f, put, submit } = fields;
  const logLabels: Record<string, string> = {
    accounts: "Счёт",
    goals: "Цель",
    transactions: "Операция",
    tx: "Операция",
    plans: "План",
    rules: "Правило",
    schedules: "Шаблон",
    preferences: "Настройки",
    loan_payments: "График кредита",
  };
  return (
    <>
      {" "}
      {modal === undoTitle &&
        (d.undo && f.undoVersion === d.version ? (
          <>
            <UndoDetails info={d.undo} controls={controls} />
            {submit("Подтвердить отмену")}
          </>
        ) : (
          <p role="alert">Бюджет изменился. Откройте отмену заново.</p>
        ))}
      {modal === historyTitle && (
        <BalanceHistory version={d.version} cash={cash} />
      )}
      {modal === "Журнал изменений" && (
        <>
          {journal.isLoading
            ? "Загрузка…"
            : journal.isError
              ? "Не удалось получить журнал"
              : journal.data?.length
                ? journal.data.map((r, i: number) => {
                    const a = r.previous,
                      c = r.current_data;
                    return (
                      <div className="history" key={i}>
                        <small>
                          № {r.version} ·{" "}
                          {new Date(r.modified).toLocaleString("ru")}
                        </small>
                        <b>
                          {logLabels[r.section] ||
                            (
                              {
                                events: "Событие",
                                limits: "Лимит",
                                loans: "Кредит",
                                profiles: "Профиль",
                              } as Record<string, string>
                            )[r.section] ||
                            r.section}{" "}
                          · {c?.name || a?.name || r.entity.split("/").at(0)}
                        </b>
                        <p>
                          {a == null
                            ? "Добавлено"
                            : c == null
                              ? "Удалено"
                              : "Изменено"}{" "}
                          {a?.amount != null && cash(a.amount)}{" "}
                          {a?.amount !== c?.amount && c?.amount != null
                            ? " → " + cash(c.amount)
                            : ""}{" "}
                          {a?.category !== c?.category && c?.category}
                        </p>
                      </div>
                    );
                  })
                : "Записей пока нет"}
          <div className="pair">
            {!!f.offset &&
              line("Новее", "", () => put("offset", (f.offset ?? 0) - 100))}
            {journal.data?.length === 100 &&
              line("Старее", "", () => put("offset", (f.offset || 0) + 100))}
          </div>
        </>
      )}
    </>
  );
}
