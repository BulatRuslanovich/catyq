import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { testConfig } from "./test-api.mjs";

const { endpoint: base, password } = testConfig();
const headers = { "X-Catyq": "1" };

async function req(path, data) {
  const response = await fetch(base + path, {
    redirect: "error",
    headers: { ...headers, "Idempotency-Key": randomUUID() },
    method: data ? "POST" : "GET",
    body: data
      ? Buffer.isBuffer(data)
        ? data
        : JSON.stringify(data)
      : undefined,
  });
  const j = await response.json();
  assert.ok(response.ok, path + " " + j.message);
  return j;
}

const { access } = await req("auth/login", { mobile: true, password });
headers.Authorization = "Bearer " + access;
const d = await req("dashboard");
assert.equal(
  process.argv.length,
  3,
  "Expected one synthetic PDF and an empty database",
);
assert.equal(d.setup, true, "Run only on an empty test database");
await req("setup", {
  version: d.version,
  data: {
    zone: "Europe/Moscow",
    start: d.month + "-01",
    accounts: [{ id: "t", name: "Тест", date: d.month + "-01", opening: 0 }],
    schedules: d.plan,
  },
});
const csv = Buffer.from(
  [
    "Дата;Сумма;Описание;ID",
    ...Array.from({ length: 20000 }, (_, i) => d.month + "-01;-1,01;Shop;" + i),
  ].join("\n"),
);
const rows = await req("imports?account=t", csv);
assert.equal(rows.rows.length, 20000);
await req("imports/" + rows.id + "/apply", { version: rows.version, data: {} });
const times = [];
for (let i = 0; i < 53; i++) {
  const start = performance.now();
  const report = await req("dashboard");
  if (i === 0)
    console.log("first dashboard after apply ms", performance.now() - start);
  if (i >= 3) times.push(performance.now() - start);
  assert.equal(report.rows.length, 20000);
}
console.log("p95 ms", times.sort((a, b) => a - b)[47]);
const file = await readFile(process.argv[2]);
const start = performance.now();
const pdf = await req(
  "imports?account=t&profile=" +
    encodeURIComponent(JSON.stringify({ total_in: 0, total_out: 101000 })),
  file,
);
assert.equal(pdf.rows.length, 1000);
const elapsed = performance.now() - start;
console.log("PDF ms", elapsed);
const page = await req("transactions?account=t&search=shop&offset=19500");
assert.equal(page.length, 500);
assert.equal((await req("transactions?account=t&offset=20000")).length, 0);
if (process.env.CATYQ_ENFORCE_TARGETS === "1") {
  assert.ok(times[47] < 1000, "Warm dashboard exceeded 1 second");
  assert.ok(elapsed < 30000, "PDF exceeded 30 seconds");
}
