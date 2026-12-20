import { describe, expect, it } from "vitest";
import { guidedData } from "./budgetRequests";

describe("budget shortcuts", () => {
  it("keeps total reserve and goal balances in integer kopecks", () => {
    expect(
      guidedData("Мой резерв", {
        reserve: "80 000,01",
        account: "s",
        reserveGoals: [{ id: "loan", name: " Кредит ", balance: "320.55" }],
      }),
    ).toEqual({
      path: "reconcile",
      data: {
        reserve: 8000001,
        reserve_account: "s",
        reserve_goals: [{ id: "loan", name: "Кредит", balance: 32055 }],
      },
    });
  });

  it.each([
    ["Расход из резерва", "reserve-expense"],
    ["Досрочное погашение", "loan-payment"],
  ])(
    "links an existing purchase instead of creating a second debit for %s",
    (title, path) => {
      expect(
        guidedData(title, { original: "t1", goal: "g1", amount: "150" }),
      ).toEqual({
        path,
        data: { existing: "t1", goal: "g1", undo: false },
      });
    },
  );

  it.each([
    ["Новый платёж", "bill"],
    ["Ближайшая зарплата", "salary"],
  ])("keeps the due date across a year boundary for %s", (title, kind) => {
    expect(
      guidedData(title, { date: "2027-01-04", name: " План ", amount: "6000" }),
    ).toEqual({
      path: "events",
      data: {
        date: "2027-01-04",
        name: "План",
        quick_plan: kind,
        amount: 600000,
      },
    });
  });

  it("rejects negative reserves and zero payments", () => {
    expect(() => guidedData("Мой резерв", { reserve: "-0.01" })).toThrow(
      "Резерв",
    );
    expect(() => guidedData("Новый платёж", { amount: "0" })).toThrow(
      "больше нуля",
    );
  });
});
