import { X } from "lucide-react";
import { BudgetBasics } from "../../BudgetBasics";
import type { DashboardModel } from "../dashboard";
import { AccountsDialogs } from "./AccountsDialogs";
import { CalculationDialogs } from "./CalculationDialogs";
import { CapitalDialogs } from "./CapitalDialogs";
import { EntryDialogs } from "./EntryDialogs";
import { HistoryDialogs } from "./HistoryDialogs";
import { ImportsDialogs } from "./ImportsDialogs";
import { PlanDialogs } from "./PlanDialogs";
import { PreferencesDialogs } from "./PreferencesDialogs";
import { ReportsDialogs } from "./ReportsDialogs";
import { ScheduleDialogs } from "./ScheduleDialogs";
import { submitDialog } from "./submit";

export function Dialog({ model }: { model: DashboardModel }) {
  const {
    hide,
    hidden,
    modal,
    preview,
    batch,
    dialog,
    open,
    close,
    action,
    amount,
    primary,
    fail,
    refreshNotice,
    card,
    tx,
    editPlan,
    visit,
    controls,
    fields,
  } = model;
  const { d, b } = model;
  return (
    <dialog
      aria-labelledby="modal-heading"
      className={
        ["Отчёты", "Реакции маскота", "Маршрут", "Прогноз капитала"].includes(
          modal,
        ) ||
        (modal === "Выписка" && batch)
          ? "wide"
          : ""
      }
      ref={dialog}
      onCancel={close}
      onClick={(e) => {
        // Reveal the expanded controls above the sticky save button.
        const section = (e.target as Element).closest("summary")?.parentElement;
        if (!(section instanceof HTMLDetailsElement) || section.open) return;
        requestAnimationFrame(() => {
          if (section.open && section.isConnected)
            section.scrollIntoView({ block: "nearest" });
        });
      }}
    >
      <header>
        <h2 id="modal-heading">{modal}</h2>
        <button className="square" onClick={close} title="Закрыть">
          <X />
        </button>
      </header>
      {modal && refreshNotice}
      {hidden && !["Реакции маскота"].includes(modal) ? (
        primary("Показать суммы", () => hide("off"))
      ) : (
        <form
          key={modal}
          onSubmit={(e) => {
            e.preventDefault();
            action(() => submitDialog(model));
          }}
        >
          <BudgetBasics
            card={card}
            modal={modal}
            d={d}
            fields={fields}
            controls={controls}
            preview={preview}
            tx={tx}
            visit={visit}
            plan={() => editPlan(b.schedules, "Шаблон месяца")}
            loan={() =>
              open("Автокредит", {
                ...b,
                reserve: amount(b.reserve),
                payments: b.loan_payments.map((p) => ({
                  ...p,
                  amount: amount(p.amount),
                })),
                debt: amount(b.debt),
                last_payment: amount(b.last_payment),
              })
            }
          />
          <CalculationDialogs model={model} />
          <EntryDialogs model={model} />
          <CapitalDialogs model={model} />
          <PlanDialogs model={model} />
          <AccountsDialogs model={model} />
          <PreferencesDialogs model={model} />
          <HistoryDialogs model={model} />
          <ScheduleDialogs model={model} />
          <ImportsDialogs model={model} />
          <ReportsDialogs model={model} />
          {fail}
        </form>
      )}
    </dialog>
  );
}
