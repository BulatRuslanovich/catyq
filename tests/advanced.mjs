import { checkExchange } from "./contract.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { testConfig } from "./test-api.mjs";

const { endpoint: url, password } = testConfig();
assert.equal(
  process.argv.length,
  6,
  "Expected four PDFs: certificate, mismatch, monthly, monthly mismatch",
);
const headers = { "X-Catyq": "1" };

async function req(
  path,
  data,
  status = 200,
  key = randomUUID(),
  method = data ? "POST" : "GET",
) {
  const res = await fetch(url + path, {
    redirect: "error",
    method,
    headers: { ...headers, "Idempotency-Key": key },
    body: data
      ? Buffer.isBuffer(data)
        ? data
        : JSON.stringify(data)
      : undefined,
  });
  const j = await res.json();
  assert.equal(res.status, status, path + " " + j.message);
  checkExchange(method, path, data, res.status, j);
  return j;
}

headers.Authorization =
  "Bearer " + (await req("auth/login", { mobile: true, password })).access;

const home = () => req("dashboard?month=2026-12");

let d = await home();
assert.ok(d.setup, "Use a fresh disposable database");
const accounts = ["t", "s"].map((id) => ({
  id,
  kind: "card",
  name: id,
  opening: 100000,
  date: "2026-12-01",
}));
await req("setup", {
  version: d.version,
  data: {
    zone: "Europe/Moscow",
    start: "2026-12-01",
    accounts,
    schedules: d.plan,
  },
});
d = await home();

const save = async (path, data = {}, key = randomUUID()) => {
  const r = await req(path, { version: d.version, data }, 200, key);
  d = await home();
  assert.equal(d.version, r.version);
};

const preview = async (path, data) => req(path, { version: d.version, data });

const route = {
  lines: [
    { date: "2026-12-31", name: "Туда", amount: 110000 },
    { date: "2027-01-01", name: "Обратно", amount: 120000 },
  ],
};
const check = await preview("routes/preview", route);
assert.equal(check.months.length, 2);
assert.equal((await home()).free, d.free);
const prev = d.free;
await save("routes", route);
assert.equal(d.free, prev - 110000);
await save(
  "routes/" + d.items.find((i) => i.name === "Туда").route + "/cancel",
);
assert.equal(d.free, prev);
const version = d.version;
const key = randomUUID();
await save("preferences", { freshness: 4, warn: ["Магазин"] }, key);
assert.equal((await req("requests/" + key)).version, d.version);
assert.equal(d.freshness, 4);
const edit = { version, data: { ...accounts[0], name: "Карта" } };
await req("accounts/t", edit, 200, randomUUID(), "PATCH");
await req("accounts/t", edit, 409, randomUUID(), "PATCH");
d = await home();
assert.equal(d.book.accounts[0].name, "Карта");
const closeKey = randomUUID();
const closeVersion = d.version;
await save("plans/2026-12/close", {}, closeKey);
const closed = await req(
  "plans/2026-12/close",
  { version: closeVersion, data: {} },
  200,
  closeKey,
);
assert.equal(closed.version, d.version);
assert.deepEqual(await req("requests/" + closeKey), closed);
await req(
  "plans/2026-12/close",
  { version: closeVersion, data: { changed: true } },
  409,
  closeKey,
);
const frozen = d.closed_version;
assert.ok(frozen);

const upload = async (path, expected = 200) =>
  req("imports?account=t", await readFile(path), expected);

await upload(process.argv[3], 422);
const batch = await upload(process.argv[2]);
assert.ok(batch.verified);
assert.equal(batch.rows.length, 2);
assert.equal(batch.rows[0].name, "Супермаркет Тест");
assert.equal(batch.rows[1].page, 2);
const path = "imports/" + batch.id + "/";
const diff = await preview(path + "preview", {});
assert.equal(diff.changes[0].after, 41235);
assert.equal((await home()).closed_version, frozen);
await req(path + "apply", { version: d.version, data: {} }, 422);
await save(path + "apply", { reopen: true });
assert.equal(d.plan.closed, false);
assert.equal(d.gross, 41235);
assert.equal((await upload(process.argv[2])).applied, true);
{
  await upload(process.argv[5], 422);
  const monthly = await upload(process.argv[4]);
  assert.ok(monthly.verified);
  assert.equal(monthly.income, 13300);
  assert.equal(monthly.out, 82470);
  assert.deepEqual(
    monthly.rows.map((r) => !!r.candidate),
    [true, false, true, false],
  );
  assert.equal(monthly.rows[0].time, "");
  assert.equal(monthly.rows[0].same_import, true);
  const prefix = "imports/" + monthly.id + "/";
  await req(prefix + "apply", { version: d.version, data: {} }, 422);
  const decisions = Object.fromEntries(
    monthly.rows.filter((r) => r.candidate).map((r) => [r.id, "skip"]),
  );
  await save(prefix + "apply", { decisions });
  assert.equal(d.rows.length, 4);
  assert.equal(d.gross, 82470);
  await save(prefix + "undo");
  assert.equal(d.rows.length, 2);
  console.log(
    "PASS monthly PDF, cashback, missing time, overlap, multiplicity, undo",
  );
}
await save("rules", { category: "Тест", name: "Супермаркет", priority: 1 });
const { changes } = await preview("rules/preview", {});
assert.equal(changes.length, 1);
await save("rules/apply", { ids: changes.map((c) => c.id) });
assert.equal(d.spent["Тест"], 41235);
await req(path + "undo", { version: d.version, data: {} }, 409);
await save(path + "undo", { keep_edited: true });
assert.equal(d.rows.length, 1);
assert.ok((await req("history?section=transactions")).length >= 3);
await save("loans", {
  raised: true,
  payments: [{ date: "2027-02-01", amount: 12345 }],
});
assert.equal(d.book.loan_end, "2027-02");
assert.equal((await req("plans/2027-03")).target, 6000000);
await req("auth/logout", {});
console.log(
  "PASS route, version, history, closed month diff, PDF, controls, rules, partial undo, loan",
);
