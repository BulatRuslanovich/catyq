import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { dayStatus } from "./dayStatus";
import { dayBudget } from "./schema";

const q = dayBudget.parse(
  JSON.parse(
    readFileSync(
      new URL("../../fixtures/api/payday.json", import.meta.url),
      "utf8",
    ),
  ).day_budget,
);
const over = {
  ...q,
  limit: 132374,
  spent: 185500,
  over: 53126,
  remaining: 0,
  tomorrow: 128579,
};
const gap = { date: "2026-12-22", amount: 500 };

test("the cap can cover a risk at the original guide", () => {
  expect(dayStatus({ ...q, risk: gap }, null).label).toBe("В пределах бюджета");
});

test("a later shortage does not affect redistribution before payday", () => {
  const status = dayStatus(over, { ...gap, date: "2027-01-04" });
  expect(status.label).toBe("Лимит перераспределён");
  expect(status.tomorrow?.replace(/\s/g, " ")).toBe(
    "Лимит на завтра — 1 285,79 ₽ (−37,95 ₽)",
  );
});

test("a bill due before income takes priority even when the total is positive", () => {
  const status = dayStatus({ ...over, risk: { ...gap, amount: 2200 } }, gap);
  expect(status.label).toBe("Риск нехватки денег");
  expect(status.gap).toEqual(gap);
  expect(status.tomorrow).toBeUndefined();
});

test("zero tomorrow differs from the end of the period", () => {
  expect(dayStatus({ ...over, tomorrow: 0 }, null).tomorrow).toContain("0 ₽");
  expect(dayStatus({ ...over, tomorrow: null }, null).tomorrow).toBeUndefined();
  expect(dayStatus({ ...over, tomorrow: over.limit }, null).tomorrow).toContain(
    "без изменений",
  );
});
