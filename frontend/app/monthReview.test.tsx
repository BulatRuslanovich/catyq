import { readFileSync } from "node:fs";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { rub } from "./money";
import { report } from "./schema";
import { BalanceStatus, reviewDate } from "./workspace/dialogs/BalanceStatus";
import { ReportsDialogs } from "./workspace/dialogs/ReportsDialogs";

const budget = report.parse(
  JSON.parse(
    readFileSync(
      new URL("../../fixtures/api/payday.json", import.meta.url),
      "utf8",
    ),
  ),
);

function monthReview(target: number, closed = false) {
  const model = {
    modal: "Сверка месяца",
    m: budget.month,
    d: { ...budget, saved: -200000, target },
    plan: { ...budget.plan, closed },
    accounts: budget.book.accounts,
    items: [],
    item: () => null,
    rows: [],
    review: () => false,
    fields: {},
    controls: {
      acc: (id: string) => id,
      line: (name: string, value: string | number) =>
        name + " " + (typeof value === "number" ? rub(value) : value),
      primary: (name: string) => name,
    },
  } as unknown as ComponentProps<typeof ReportsDialogs>["model"];
  return renderToStaticMarkup(<ReportsDialogs model={model} />);
}

test("withdrawals remain visible without a savings target or a suggested deposit", () => {
  const view = monthReview(0);
  expect(view).toContain("Из накоплений использовано " + rub(200000));
  expect(view).not.toContain("Записать перевод");
  expect(view).toContain("Все операции разобраны");
  expect(view).toContain("Сверить остатки");
  expect(monthReview(300000)).toContain(
    "Записать перевод до цели " + rub(500000),
  );
  const closed = monthReview(300000, true);
  expect(closed).not.toContain("Записать перевод");
  expect(closed).not.toContain("Сверить остатки");
  expect(closed).toContain("Открыть для пересмотра");
});

test("comparison distinguishes missing history, initial balance, match and discrepancies", () => {
  const row = (difference: number | null, cash = false, checked?: string) =>
    renderToStaticMarkup(
      <BalanceStatus
        name="Счёт"
        difference={difference}
        cash={cash}
        checked={checked}
      />,
    );
  expect(row(null)).toContain("Ещё не сверяли");
  expect(row(null, false, "2026-12-19")).toContain("Остаток записан");
  expect(row(0)).toContain("Остатки совпадают");
  expect(row(-50000)).toContain("В банке на " + rub(50000) + " меньше");
  expect(row(30005, true)).toContain("Наличных на " + rub(30005) + " больше");
});

test("reconciliation starts on the last elapsed day of the selected month", () => {
  expect(reviewDate("2028-02", "2028-03-20")).toBe("2028-02-29");
  expect(reviewDate("2028-03", "2028-03-20")).toBe("2028-03-20");
  expect(reviewDate("2028-04", "2028-03-20")).toBeNull();
});
