import type { Draft } from "./models";
import { cents } from "./money";

export const shortcuts = [
  "Мой резерв",
  "Ближайшая зарплата",
  "Новый платёж",
  "Досрочное погашение",
  "Расход из резерва",
];

export function guidedData(modal: string, f: Draft) {
  if (modal === "Мой резерв") {
    const reserve = cents(f.reserve);
    if (reserve < 0) throw Error("Резерв не может быть отрицательным");
    return {
      path: "reconcile",
      data: {
        reserve,
        reserve_account: f.account || "",
        reserve_goals: (f.reserveGoals ?? []).map((g) => ({
          ...g,
          name: g.name.trim(),
          balance: cents(g.balance),
        })),
      },
    };
  }
  const path =
    modal === "Досрочное погашение"
      ? "loan-payment"
      : modal === "Расход из резерва"
        ? "reserve-expense"
        : "";
  if (path && f.original)
    return {
      path,
      data: { existing: f.original, undo: !!f.undo, goal: f.goal || "" },
    };
  const amount = cents(f.amount);
  if (amount <= 0) throw Error("Введите сумму больше нуля");
  if (path)
    return {
      path,
      data: {
        amount,
        goal: f.goal || "",
        name: f.name?.trim(),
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
