import { expect, test } from "vitest";
import { expenseData, repeatTransaction } from "./expense";

test("repeating a linked bank transfer starts an independent manual transfer", () => {
  const transfer = {
    id: "out",
    original: "in",
    account: "card",
    amount: -1550,
    kind: "transfer" as const,
    category: "Перевод",
    date: "2026-12-01",
    name: "Накопления",
    external: "statement-1",
    batch: "batch-1",
    posted: "2026-12-02",
  };
  const copy = repeatTransaction(transfer, [
    {
      ...transfer,
      id: "in",
      account: "savings",
      original: "out",
      amount: 1550,
    },
  ]);
  expect(copy).toMatchObject({
    account: "card",
    peer: "savings",
    amount: -1550,
  });
  for (const field of [
    "date",
    "id",
    "original",
    "posted",
    "batch",
    "external",
  ]) {
    expect(copy[field]).toBeUndefined();
  }
});

test("the direction of a transfer only comes from its switch", () => {
  const draft = { kind: "transfer", amount: "12,34" };
  expect(expenseData(draft, []).amount).toBe(-1234);
  expect(expenseData({ ...draft, incoming: true }, []).amount).toBe(1234);
  for (const amount of ["-12,34", "0", ""]) {
    expect(() => expenseData({ ...draft, amount }, [])).toThrow("больше нуля");
  }
});

test("both parts of a receipt must be positive", () => {
  const draft = { kind: "expense", split: true, amount: "1,50", second: "Быт" };
  for (const first of ["0", "1,50", "1,51"]) {
    expect(() => expenseData({ ...draft, first }, [])).toThrow("Первая часть");
  }
});

test("editing a split preserves existing allocations and ignores hidden fields", () => {
  const parts = [
    { amount: 1500, category: "Продукты", funded: 500, goal: "g" },
    { amount: 2042, category: "Быт", item: "home" },
  ];
  const edited = expenseData(
    {
      kind: "expense",
      amount: "35,42",
      split: true,
      parts,
      category: "Продукты",
      first: "15",
      second: "Быт",
      funded: "10",
      goal: "old",
    },
    [],
  );
  expect(edited.parts).toMatchObject(parts);
  expect(edited.funded).toBe(0);
  expect(edited.goal).toBe("");
});
