import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { editablePayments, installments, loanData, loanDraft } from "./loan";
import { report } from "./schema";

const book = report.parse(
  JSON.parse(
    readFileSync(
      new URL("../../fixtures/api/payday.json", import.meta.url),
      "utf8",
    ),
  ),
).book;
const draft = {
  loanMode: "auto",
  debt: "170000",
  loanMonthly: "29000",
  loanDate: "2027-01-05",
  loanRate: "14,5",
} as const;

test("the remaining total already includes interest and the first unpaid month is January", () => {
  const data = loanData(draft);
  expect(data.loan_rate_bps).toBe(1450);
  expect(data.loan_end).toBe("2027-06");
  expect(data.last_payment).toBe(2500000);
  expect(data.payments.map((p) => p.amount)).toEqual([
    2900000, 2900000, 2900000, 2900000, 2900000, 2500000,
  ]);
  expect(data.payments.map((p) => p.date)).toEqual(
    [1, 2, 3, 4, 5, 6].map((m) => "2027-0" + m + "-05"),
  );
  const reopened = loanDraft(
    { ...book, ...data, loan_payments: data.payments },
    "2026-12-20",
  );
  expect(loanData(reopened)).toEqual(data);
  expect(loanData({ ...draft, loanExtra: "75000" })).toEqual(data);
});

test("clamps short months without changing the original day and keeps every kopeck", () => {
  expect(installments(201, 100, "2028-01-31")).toEqual([
    { date: "2028-01-31", amount: 100 },
    { date: "2028-02-29", amount: 100 },
    { date: "2028-03-31", amount: 1 },
  ]);
  expect(installments(200, 100, "2027-01-31")).toHaveLength(2);
  expect(installments(90, 100, "2027-01-31")).toEqual([
    { date: "2027-01-31", amount: 90 },
  ]);
  expect(() => installments(100, 0, "2027-02-15")).toThrow();
  expect(() => installments(1201, 1, "2027-01-01")).toThrow();
  expect(() => installments(100, 20, "2027-02-29")).toThrow();
});

test("manual corrections survive saving and reopening without a template duplicate", () => {
  const payments = editablePayments(loanData(draft).payments);
  payments[1].date = "2027-02-07";
  const manual = loanData({ ...draft, loanMode: "manual", payments });
  expect(manual.loan_monthly).toBeNull();
  const reopened = loanDraft(
    { ...book, ...manual, loan_payments: manual.payments },
    "2027-01-15",
  );
  expect(reopened.loanMode).toBe("manual");
  expect(loanData(reopened)).toEqual(manual);
  expect(() =>
    loanData({ ...reopened, payments: [payments[0], payments[0]] }),
  ).toThrow();
});

test("the suggested date uses the next template day across New Year", () => {
  const input = loanDraft(
    {
      ...book,
      loan_end: "",
      last_payment: null,
      loan_payments: [],
      schedules: {
        ...book.schedules,
        items: [
          {
            id: "loan",
            kind: "bill",
            name: "Автокредит",
            date: "2026-12-05",
            amount: 2900000,
          },
        ],
      },
    },
    "2026-12-20",
  );
  expect(input.loanDate).toBe("2027-01-05");
  expect(input.loanMonthly).toBe("29000");
});
