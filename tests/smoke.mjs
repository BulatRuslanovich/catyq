import { checkExchange } from "./contract.mjs";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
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
  checkExchange(body ? "POST" : "GET", path, body, r.status, j);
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

const imported = await apply();
assert.deepEqual(imported, await apply());
assert.deepEqual(await req("requests/" + key), imported);
await req("imports/" + b.id + "/apply", { ...body, data: {} }, key, 409);
assert.equal((await req(upload({}), csv)).applied, true);
let after = await dashboard();
assert.equal(after.rows.length, d.rows.length + 3);
assert.equal(after.actual, d.actual + 61978);
assert.equal((await req("transactions?account=t&search=ТЕСТовый")).length, 1);
assert.deepEqual(await req("transactions?account=unknown"), []);
assert.deepEqual(await req("transactions?search=%25"), []);
assert.deepEqual(await req("transactions?offset=3"), []);
assert.deepEqual(await req("transactions?month=2026-11"), []);
assert.equal(
  (await req("transactions?month=2026-13", null, null, 422)).field,
  "month",
);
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
const unsupported = await fetch(endpoint + "transactions", {
  method: "PUT",
  headers,
  redirect: "error",
  body: JSON.stringify(payment),
});
assert.equal(unsupported.status, 405);
assert.equal(unsupported.headers.get("allow"), "GET, POST");
assert.equal((await unsupported.json()).code, 405);
assert.equal(
  (await req("transactions", { data: payment.data }, randomUUID(), 422)).field,
  "version",
);
assert.equal(
  (await req("dashboard?month=2026-13", null, null, 422)).field,
  "month",
);
const missingHeader = await fetch(endpoint + "transactions", {
  method: "POST",
  headers: { Authorization: headers.Authorization, "Idempotency-Key": key2 },
  body: JSON.stringify(payment),
  redirect: "error",
});
assert.equal(missingHeader.status, 403);
const forbidden = await missingHeader.json();
checkExchange("POST", "transactions", payment, 403, forbidden);
assert.equal(forbidden.field, "X-Catyq");
assert.equal(
  (
    await req(
      "transactions",
      { version: payment.version, data: [] },
      randomUUID(),
      422,
    )
  ).field,
  "data",
);

const send = () => req("transactions", payment, key2);

assert.deepEqual(await req("requests/" + key2), { version: null });
for (const [field, invalid] of [
  ["amount", 0],
  ["date", "2026-02-30"],
  ["kind", "other"],
  ["account", "missing"],
]) {
  const failure = await req(
    "transactions",
    { ...payment, data: { ...payment.data, [field]: invalid } },
    randomUUID(),
    422,
  );
  assert.equal(failure.field, "data." + field);
}
assert.equal(
  (await req("transactions", payment, null, 422)).field,
  "Idempotency-Key",
);

// Drop the connection after the real Rust server commits, before the client gets the receipt.
const writeHeaders = { ...headers, "Idempotency-Key": key2 };
const proxy = createServer(async (request, response) => {
  try {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const result = await fetch(endpoint + "transactions", {
      method: "POST",
      headers: writeHeaders,
      redirect: "error",
      body: Buffer.concat(chunks),
    });
    if (result.status !== 200) return response.writeHead(result.status).end();
    await result.arrayBuffer();
    response.destroy();
  } catch {
    response.writeHead(502).end();
  }
});
proxy.listen(0, "127.0.0.1");
await once(proxy, "listening");
try {
  await assert.rejects(
    fetch("http://127.0.0.1:" + proxy.address().port, {
      method: "POST",
      body: JSON.stringify(payment),
    }),
    TypeError,
  );
} finally {
  proxy.close();
}
const committed = await req("requests/" + key2);
assert.equal(committed.version, payment.version + 1);
assert.deepEqual(await send(), committed);
const changed = await req(
  "transactions",
  { ...payment, data: { ...payment.data, amount: -100 } },
  key2,
  409,
);
assert.equal(changed.field, "Idempotency-Key");
assert.equal((await req("transactions?month=2026-12")).length, 1);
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
// Two sessions edit the same expense at the same revision. Only one can win.
const peer = await req("auth/login", { mobile: true, password });
const path = "transactions/" + manual.id;
const edits = await Promise.all(
  [access, peer.access].map(async (token, index) => {
    const body = {
      version: fresh.version,
      data: { ...manual, name: "Device " + index },
    };
    const response = await fetch(endpoint + path, {
      method: "PATCH",
      redirect: "error",
      headers: {
        ...headers,
        Authorization: "Bearer " + token,
        "Idempotency-Key": randomUUID(),
      },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    checkExchange("PATCH", path, body, response.status, result);
    if (response.status === 409) assert.equal(result.field, "version");
    return response.status;
  }),
);
assert.deepEqual(edits.toSorted(), [200, 409]);
const edited = await dashboard();
assert.equal(edited.version, fresh.version + 1);
assert.equal(edited.rows[0].name, "Device " + edits.indexOf(200));
const deletion = { version: edited.version, data: { id: manual.id } };
const del = await fetch(endpoint + path, {
  redirect: "error",
  method: "DELETE",
  headers,
  body: JSON.stringify(deletion),
});
assert.equal(del.status, 200);
checkExchange("DELETE", path, deletion, del.status, await del.json());
assert.deepEqual((await dashboard()).rows, d.rows);
console.log(
  "PASS lost response, same-key conflict, invalid fields, two independent sessions",
);
await req("auth/logout", {});
await req("dashboard", null, null, 401);
console.log("PASS auth, totals, apply, replay, undo, preview, logout");
