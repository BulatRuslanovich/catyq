import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { checkRequest, checkResponse } from "./contract.mjs";

const fixture = (name) =>
  JSON.parse(
    readFileSync(new URL("../fixtures/api/" + name + ".json", import.meta.url)),
  );

const dashboard = (data) => checkResponse("GET", "dashboard", 200, data);

test("A reserve expense can draw from a goal or the unassigned portion", () => {
  for (const path of ["reserve-expense", "reserve-expense/preview"]) {
    const validate = (data) => checkRequest("POST", path, { version: 1, data });

    const debit = { account: "card", date: "2026-12-19", amount: 50000 };
    validate({ ...debit, name: "Tickets", goal: "holiday" });
    validate({ existing: "purchase" });
    assert.throws(() => validate(debit));
  }
});

test("Early loan payments accept either a new withdrawal or an existing expense", () => {
  for (const path of ["loan-payment", "loan-payment/preview"]) {
    const validate = (data) => checkRequest("POST", path, { version: 1, data });

    validate({ account: "save", date: "2026-12-19", amount: 50000 });
    validate({ existing: "withdrawal", undo: true });
    assert.throws(() => validate({ existing: "" }));
    assert.throws(() =>
      validate({ account: "save", date: "2026-12-19", amount: -1 }),
    );
  }
});

test("OpenAPI accepts both dashboard states and requires the core financial fields", () => {
  for (const name of ["setup", "before", "after", "payday"])
    dashboard(fixture(name));
  for (const field of [
    "version",
    "today",
    "month",
    "book",
    "daily",
    "day_budget",
    "reserve",
    "salary",
    "forecast",
    "free",
    "rows",
    "plan",
  ]) {
    const bad = fixture("after");
    delete bad[field];
    assert.throws(() => dashboard(bad), /dashboard/);
  }
  const bad = fixture("after");
  delete bad.rows[0].amount;
  assert.throws(() => dashboard(bad), /dashboard/);
  bad.rows[0].amount = 3542;
  assert.throws(() => dashboard(bad), /dashboard/);
  assert.throws(
    () => dashboard({ ...fixture("setup"), setup: false }),
    /dashboard/,
  );
});

test("expense, receipt, pending status and conflicts match the HTTP contract", () => {
  const expense = fixture("expense");
  checkRequest("POST", "transactions", expense);
  checkResponse("POST", "transactions", 200, fixture("receipt"));
  checkResponse("POST", "transactions", 409, fixture("conflict"));
  for (const name of ["pending", "receipt"])
    checkResponse("GET", "requests/key", 200, fixture(name));
  assert.throws(
    () => checkResponse("GET", "requests/key", 200, {}),
    /requests/,
  );
  assert.throws(
    () => checkResponse("POST", "transactions", 200, fixture("pending")),
    /transactions/,
  );
  for (const amount of [0, 12, -0.5, "-3542", -10000000001]) {
    assert.throws(
      () =>
        checkRequest("POST", "transactions", {
          ...expense,
          data: { ...expense.data, amount },
        }),
      /transactions/,
    );
  }
});

test("reconciliation requires a reserve or dated observations in integer kopecks", () => {
  const change = (data) =>
    checkRequest("POST", "reconcile", { version: 1, data });

  change({ reserve: 0 });
  change({ date: "2026-12-19", accounts: [{ id: "t", amount: 0 }] });
  for (const data of [{}, { reserve: -1 }, { reserve: 0.1 }, { accounts: [] }])
    assert.throws(() => change(data), /reconcile/);
});

test("comparison returns integer daily amounts for two months", () => {
  const d = fixture("comparison");

  const check = () => checkResponse("GET", "reports/comparison", 200, d);

  check();
  d.selected.daily[0] = 0.1;
  assert.throws(check, /comparison/);
});

test("Undo requires a version and reports the restored balances", () => {
  const after = fixture("after");
  dashboard(after);
  checkRequest("POST", "undo", { version: after.version, data: {} });
  checkResponse("POST", "undo", 200, { version: after.version + 1 });
  checkResponse("POST", "undo", 409, fixture("conflict"));
  assert.throws(() => checkRequest("POST", "undo", { data: {} }));
  delete after.undo.amounts[0].to;
  assert.throws(() => dashboard(after));
});

test("Balance history groups adjustments by version and accepts unknown balances", () => {
  const page = fixture("balance-history");

  const check = () =>
    checkResponse("GET", "history/balances?before=5", 200, page);

  check();
  page.next = 1;
  check();
  delete page.items[0].amounts[0].from;
  assert.throws(check);
});

test("The mascot compares positive amounts over matching days", () => {
  const hint = fixture("category-hint");

  const check = (category_hint) =>
    dashboard({ ...fixture("after"), category_hint });

  check(hint);
  check({ ...hint, percent: -25 });
  for (const invalid of [
    { days: 32 },
    { months: 0 },
    { percent: 0 },
    { average: 0 },
  ]) {
    assert.throws(() => check({ ...hint, ...invalid }));
  }
});

test("The mascot payday estimate keeps zero and negative free balances", () => {
  const hint = fixture("payday-hint");

  const check = (payday_hint) =>
    dashboard({ ...fixture("payday"), payday_hint });

  check(hint);
  check({ ...hint, remaining: 0 });
  check({ ...hint, remaining: -12300 });
  for (const invalid of [{ days: 0 }, { average: 0 }, { remaining: 1.5 }]) {
    assert.throws(() => check({ ...hint, ...invalid }));
  }
});

test("The card hint accepts empty cards and requires positive transferable savings", () => {
  const hint = fixture("card-hint");

  const check = (card_hint) => dashboard({ ...fixture("payday"), card_hint });

  check(hint);
  check({ ...hint, card: 0 });
  for (const invalid of [
    { card: null },
    { available: 0 },
    { available: 10.1 },
  ]) {
    assert.throws(() => check({ ...hint, ...invalid }));
  }
});

test("The loan hint requires a target for percentage progress", () => {
  const hint = fixture("loan-hint");

  const check = (loan_hint) => dashboard({ ...fixture("after"), loan_hint });

  check(hint);
  check({ ...hint, saved: 0, percent: 0 });
  check({ ...hint, target: 0, percent: null });
  for (const invalid of [
    { percent: 101 },
    { target: 0 },
    { percent: null },
    { saved: -1 },
  ]) {
    assert.throws(() => check({ ...hint, ...invalid }));
  }
});
