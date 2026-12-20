import { readFileSync } from "node:fs";
import { afterEach, expect, test, vi } from "vitest";
import {
  dashboard,
  receipt,
  requestStatus,
  saveChange,
  transactionRequest,
} from "./api";

const example = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL("../../fixtures/api/" + name + ".json", import.meta.url),
      "utf8",
    ),
  );

const save = () =>
  saveChange(
    "transactions?month=2026-12",
    example("expense"),
    "POST",
    "test-key",
  );

afterEach(() => {
  vi.restoreAllMocks();
});

test("one expense changes the dashboard total in kopecks", () => {
  expect(dashboard.parse(example("setup")).setup).toBe(true);
  const before = dashboard.parse(example("before"));
  const after = dashboard.parse(example("after"));
  const expense = transactionRequest.parse(example("expense"));
  if (after.setup) throw Error("Expected report");
  expect(before.daily).toBe(7692);
  expect(after.daily).toBe(7419);
  expect(after.day_budget?.remaining).toBe(7419);
  expect(
    dashboard.safeParse({
      ...example("before"),
      day_budget: { ...after.day_budget, usage: 101 },
    }).success,
  ).toBe(false);
  expect(after.card).toBe(96458);
  expect(after.free).toBe(80000);
  expect(before.version).toBe(expense.version);
  expect(after.version).toBe(receipt.parse(example("receipt")).version);
  expect(after.rows).toMatchObject([expense.data]);
  expect(after.actual).toBe(Number(before.actual) - expense.data.amount);
  expect(requestStatus.parse(example("pending")).version).toBeNull();
});

test("incomplete responses cannot acknowledge a write or replace the budget", () => {
  expect(requestStatus.safeParse({}).success).toBe(false);
  expect(receipt.safeParse(example("pending")).success).toBe(false);
  const broken = example("after");
  delete broken.rows[0].amount;
  expect(dashboard.safeParse(broken).success).toBe(false);
  expect(
    dashboard.safeParse({ ...example("before"), daily: 1.5 }).success,
  ).toBe(false);
});

test("a lost response with a confirmed receipt needs no second POST", async () => {
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new TypeError())
    .mockResolvedValueOnce(Response.json(example("receipt")));
  await expect(save()).resolves.toEqual(example("receipt"));
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    "/api/v1/transactions?month=2026-12",
    "/api/v1/requests/test-key",
  ]);
});

test("an unconfirmed write is replayed once with identical bytes and key", async () => {
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new TypeError())
    .mockResolvedValueOnce(Response.json(example("pending")))
    .mockResolvedValueOnce(Response.json(example("receipt")));
  await expect(save()).resolves.toEqual(example("receipt"));
  expect(fetch.mock.calls).toHaveLength(3);
  expect(fetch.mock.calls[0][1]?.headers).toHaveProperty(
    "Idempotency-Key",
    "test-key",
  );
  expect(fetch.mock.calls[2]).toEqual(fetch.mock.calls[0]);
});

test("a conflict never triggers a retry", async () => {
  const fetch = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json(example("conflict"), { status: 409 }));
  await expect(save()).rejects.toMatchObject({
    status: 409,
    field: "Idempotency-Key",
  });
  expect(fetch).toHaveBeenCalledOnce();
});

test("shared Rust payday period and today’s remaining allowance", () => {
  const d = dashboard.parse(example("payday"));
  expect(d.day_budget).toMatchObject({
    days: 16,
    spent: 65000,
    limit: 112512,
    remaining: 47512,
    usage: 58,
  });
});

test("comparison totals match the daily net spending series", async () => {
  const { comparison } = await import("./schema");
  const data = example("comparison");
  expect(comparison.parse(data).selected.gross).toBe(493500);
  data.selected.daily[0]++;
  expect(comparison.safeParse(data).success).toBe(false);
});

test("undo sends the preview version and keeps the key on retry", async () => {
  const after = dashboard.parse(example("after"));
  if (after.setup || !after.undo) throw Error("Missing undo preview");
  expect(after.undo.operation?.name).toBe("Test shop");
  expect(after.undo.amounts[0]).toMatchObject({ from: 96458, to: 100000 });
  const fetcher = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new TypeError("disconnected"))
    .mockResolvedValueOnce(Response.json({ version: null }))
    .mockResolvedValueOnce(Response.json({ version: 3 }));
  const payload = { version: after.version, data: {} };
  await expect(
    saveChange("undo", payload, "POST", "undo-key"),
  ).resolves.toEqual({ version: 3 });
  expect(fetcher.mock.calls[0]).toEqual(fetcher.mock.calls[2]);
  expect(fetcher.mock.calls[0][1]).toMatchObject({
    headers: { "Idempotency-Key": "undo-key" },
    body: JSON.stringify(payload),
  });
});

test("balance history distinguishes an unknown account balance from zero", async () => {
  const { balanceHistory } = await import("./schema");
  const raw = example("balance-history");
  const page = balanceHistory.parse(raw);
  expect(page.items[2].amounts).toHaveLength(2);
  expect(page.items.at(-1)?.amounts[0].from).toBe(0);
  expect(page.items.at(-1)?.amounts[1].from).toBeNull();
  raw.items[0].amounts[0].to = 0.1;
  expect(balanceHistory.safeParse(raw).success).toBe(false);
});
