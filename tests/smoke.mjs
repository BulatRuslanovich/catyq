import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { testConfig } from "./test-api.mjs";
const { endpoint, password } = testConfig();
const headers = { "X-Catyq": "1" };
const req = async (path, body, key, expected = 200) => {
  const r = await fetch(endpoint + path, {
    redirect: "error",
    method: body ? "POST" : "GET",
    headers: { ...headers, ...(key ? { "Idempotency-Key": key } : {}) },
    body: !body
      ? undefined
      : Buffer.isBuffer(body)
        ? body
        : JSON.stringify(body),
  });
  const j = await r.json();
  assert.equal(r.status, expected, path + " " + (j.message || ""));
  return j;
};
await req("dashboard", null, null, 401);
const { access } = await req("auth/login", { mobile: true, password });
headers.Authorization = "Bearer " + access;
const dashboard = () => req("dashboard?month=2026-12");
let d = await dashboard();
assert.equal(d.setup, true, "Use a fresh disposable database");
await req("setup", {
  version: d.version,
  data: {
    zone: "Europe/Moscow",
    start: "2026-12-01",
    accounts: [{ id: "t", name: "Тест", date: "2026-12-01", opening: 0 }],
    schedules: d.plan,
  },
});
d = await dashboard();
const csv = await readFile(new URL("../fixtures/example.csv", import.meta.url));
const upload = (profile) =>
  "imports?account=t&profile=" + encodeURIComponent(JSON.stringify(profile));
await req(upload({ total_out: 61979 }), csv, null, 422);
let b = await req(
  upload({ total_out: 61978, total_in: 8300000 }) + "&async=1",
  csv,
  null,
  202,
);
for (let i = 0; i < 100 && b.status === "processing"; i++) {
  await new Promise((resolve) => setTimeout(resolve, 150));
  b = await req("imports/" + b.id);
}
assert.equal(b.status, "ready");
assert.equal(b.rows.length, 3);
assert.equal(b.applied, false);
let key = randomUUID();
const body = {
  version: d.version,
  data: { decisions: Object.fromEntries(b.rows.map((r) => [r.id, "new"])) },
};
const apply = () => req("imports/" + b.id + "/apply", body, key);
assert.deepEqual(await apply(), await apply());
assert.equal((await req(upload({}), csv)).applied, true);
let after = await dashboard();
assert.equal(after.rows.length, d.rows.length + 3);
assert.equal(after.actual, d.actual + 61978);
await req(
  "imports/" + b.id + "/undo",
  { version: after.version, data: {} },
  randomUUID(),
);
after = await dashboard();
assert.deepEqual(after.rows, d.rows);
assert.equal(after.free, d.free);
let event = {
  version: after.version,
  data: {
    name: "Поездка",
    kind: "event",
    amount: 300000,
    category: "Топливо",
    cover: 0,
  },
};
let result = await req("scenarios/preview?month=2026-12", event);
assert.equal(result.free, d.free - 300000);
assert.equal((await dashboard()).free, d.free);
const key2 = randomUUID();
const payment = {
  version: after.version,
  data: {
    kind: "expense",
    account: "t",
    amount: -30989,
    name: "Shop",
    category: "Продукты",
    date: "2026-12-02",
  },
};
const send = () => req("transactions", payment, key2);
assert.deepEqual(await send(), await send());
await req("transactions", payment, randomUUID(), 409);
let fresh = await dashboard();
assert.equal(fresh.rows.length, d.rows.length + 1);
const manual = fresh.rows.find((t) => !d.rows.some((r) => r.id === t.id));
const second = await req(upload({}), csv);
const match = second.rows.find((r) => r.candidate === manual.id);
assert.ok(match);
const decisions = Object.fromEntries(
  second.rows.map((r) => [r.id, r.id === match.id ? "skip" : "new"]),
);
await req(
  "imports/" + second.id + "/apply",
  { version: fresh.version, data: { decisions } },
  randomUUID(),
);
fresh = await dashboard();
assert.equal(
  fresh.rows.find((t) => t.id === manual.id).external,
  match.external,
);
await req(
  "imports/" + second.id + "/undo",
  { version: fresh.version, data: {} },
  randomUUID(),
);
fresh = await dashboard();
assert.deepEqual(
  fresh.rows.find((t) => t.id === manual.id),
  manual,
);
const del = await fetch(endpoint + "transactions/" + manual.id, {
  redirect: "error",
  method: "DELETE",
  headers,
  body: JSON.stringify({ version: fresh.version, data: { id: manual.id } }),
});
assert.equal(del.status, 200);
assert.deepEqual((await dashboard()).rows, d.rows);
await req("auth/logout", {});
await req("dashboard", null, null, 401);
console.log("PASS auth, totals, apply, replay, undo, preview, logout");
