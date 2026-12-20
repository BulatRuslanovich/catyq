import { test, expect } from "vitest";
import { cents, loanReserve, rub } from "./money";

test("Копейки", () => {
  expect(cents("309,89")).toBe(30989);
  expect(cents("90.11")).toBe(9011);
  expect(rub(54230)).toBe("542,30 ₽");
  expect(() => cents("0.009")).toThrow();
});

test("Резерв на кредит показывает остаток цели без других накоплений", () => {
  const goals = [
    { name: " На КРЕДИТ ", balance: 5_000_000, amount: 8_000_000 },
    { name: "Финансовая подушка", balance: 3_000_000, amount: 3_000_000 },
  ];
  expect(loanReserve(goals)).toBe(5_000_000);
  expect(loanReserve([])).toBe(0);
});
