import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { checkExchange, checkResponse } from "./contract.mjs";
import { testConfig } from "./test-api.mjs";

const { endpoint, password } = testConfig();
const headers = { "X-Catyq": "1" };

async function request(path, body, key = randomUUID(), status = 200) {
  const method = body ? "POST" : "GET";
  const response = await fetch(endpoint + path, {
    method,
    headers: { ...headers, "Idempotency-Key": key },
    body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
  });
  const result = await response.json();
  assert.equal(response.status, status, path + " " + result.message);
  checkExchange(method, path, body, status, result);
  return result;
}

headers.Authorization =
  "Bearer " + (await request("auth/login", { mobile: true, password })).access;

const home = () => request("dashboard");

let d = await home();
if (process.argv[2] === "restart") {
  assert.equal(d.plan.closed, true);
  assert.equal(d.day_budget.spent, 10000);
  assert.equal(d.card, 40200);
  assert.equal(d.reserve, 10000);
  assert.equal(d.book.reserve, 20000);
  assert.equal(d.available, 30200);
  console.log("PASS frozen balance, reserve and SQLite restart");
  process.exit(0);
}
assert.equal(d.setup, true);
const date = d.today;

const payload = (data) => ({ version: d.version, data });

async function save(path, data) {
  const body = payload(data);
  const key = randomUUID();
  const receipt = await request(path, body, key);
  assert.deepEqual(await request("requests/" + key), receipt);
  assert.deepEqual(await request(path, body, key), receipt);
  d = await home();
  assert.equal(d.version, receipt.version);
}

const setup = {
  start: date,
  zone: "Europe/Moscow",
  accounts: [{ id: "t", name: "Test", kind: "card", date, opening: null }],
  schedules: { items: [], limits: {}, target: 3000000 },
};
await request("setup/preview", payload(setup));
await save("setup", setup);
assert.equal(d.balances[0].balance, null);
assert.equal(d.day_budget, null);
const check = { date, reserve: 10000, accounts: [{ id: "t", amount: 50200 }] };
const preview = await request("reconcile/preview", payload(check));
assert.equal(preview.available, 40200);
assert.equal((await home()).version, d.version);
await save("reconcile", check);
const csv = Buffer.from(
  "Дата;Сумма;Описание;ID\n" +
    date.split("-").reverse().join(".") +
    ";-42,75;Test;late\n",
);

const upload = () => request("imports?account=t", csv);

const batch = await upload();
await save("imports/" + batch.id + "/apply", {});
assert.equal(d.gross, 4275);
assert.equal(d.day_budget.spent, 0);
assert.equal(d.card, 50200);
assert.equal((await upload()).applied, true);
await save("imports/" + batch.id + "/undo", {});
assert.equal(d.gross, 0);
assert.equal(d.card, 50200);
await save("transactions", {
  date,
  account: "t",
  amount: -10000,
  kind: "expense",
  name: "Test",
  category: "Быт",
});
assert.equal(d.card, 40200);
assert.equal(d.day_budget.spent, 10000);
const daily = d.day_budget;
const review = await request("reconcile/preview", payload(check));
assert.equal(review.reviews[0].difference, 10000);
check.accounts[0].included = { [d.rows[0].id]: false };
await save("reconcile", check);
assert.equal(d.balances[0].difference, 0);
assert.deepEqual(d.day_budget, daily);
assert.equal(d.card, 40200);
// An imported payment can satisfy the remainder after a manual partial payment.
// Removing the batch must restore only that remainder.
const grant = {
  id: "study",
  kind: "income",
  name: "Стипендия",
  amount: 800000,
  date,
  account: "t",
  merchant: "University",
};
await save("events", grant);
const expectedForecast = d.forecast;
await save("transactions", {
  date,
  account: "t",
  kind: "income",
  amount: 200000,
  item: grant.id,
  category: "Доход",
  name: "First part",
});
assert.equal(d.expected, 600000);
assert.equal(d.forecast, expectedForecast);
const deposit = await request(
  "imports?account=t",
  Buffer.from(
    "Дата;Сумма;Описание;ID\n" +
      date.split("-").reverse().join(".") +
      ";6000,00;University;grant\n",
  ),
);
const row = deposit.rows[0];
assert.equal(row.matches[0].id, grant.id);
await save("imports/" + deposit.id + "/apply", {
  links: { [row.id]: grant.id },
  after_check: { [row.id]: true },
});
assert.equal(d.expected, 0);
assert.equal(d.day_budget.expected, 0);
assert.equal(d.card, 840200);
assert.equal(d.forecast, expectedForecast);
await save("imports/" + deposit.id + "/undo", {});
assert.equal(d.expected, 600000);
assert.equal(d.card, 240200);
assert.equal(d.forecast, expectedForecast);
const manual = d.rows.find((t) => t.item === grant.id);
const response = await fetch(endpoint + "transactions/" + manual.id, {
  method: "DELETE",
  headers: { ...headers, "Idempotency-Key": randomUUID() },
  body: JSON.stringify(payload({ id: manual.id })),
});
assert.equal(response.status, 200);
d = await home();
assert.equal(d.expected, 800000);
assert.equal(d.card, 40200);
await save("plans/" + d.month + "/close", {});
const comparePath = "reports/comparison?month=" + d.month + "&compare=2024-01";
const afterClose = await request(comparePath);
checkResponse("GET", comparePath, 200, afterClose);
assert.equal(
  afterClose.selected.gross,
  afterClose.selected.daily.reduce((sum, n) => sum + n, 0),
);
assert.equal(afterClose.selected.gross, d.gross);
assert.equal(afterClose.history.at(-1).total, d.total);
const pdf = await fetch(endpoint + "reports/monthly.pdf?month=" + d.month, {
  headers,
});
assert.equal(pdf.status, 200);
assert.equal(pdf.headers.get("content-type"), "application/pdf");
assert.equal(
  Buffer.from(await pdf.arrayBuffer())
    .subarray(0, 5)
    .toString(),
  "%PDF-",
);
await save("reconcile", { reserve: 20000 });
assert.deepEqual(await request(comparePath), afterClose);
assert.equal(d.available, 30200);
assert.equal(
  (await request("reports?month=" + d.month + "&days=1")).reserve,
  10000,
);
console.log(
  "PASS reconciliation, receipt replay, same-day import, undo, purchase, closed month",
);
