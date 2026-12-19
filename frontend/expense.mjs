import { chromium, expect } from "@playwright/test";
import { testConfig } from "../tests/test-api.mjs";
import { checkResponse } from "../tests/contract.mjs";
const { endpoint, password } = testConfig();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(7500);
  const write = async (path, data) => {
    const res = await page.request.post(endpoint + path, {
      data,
      headers: { "X-Catyq": "1" },
    });
    expect(res.status()).toBe(200);
  };
  await write("auth/login", { password });
  const dash = async () => {
    const d = await (await page.request.get(endpoint + "dashboard")).json();
    checkResponse("GET", "dashboard", 200, d);
    return d;
  };
  const first = await dash();
  expect(first.setup).toBe(true);
  const start = first.month + "-01";
  await write("setup", {
    version: first.version,
    data: {
      zone: "Europe/Moscow",
      start,
      accounts: [
        { id: "t", name: "Test", kind: "card", opening: 100000, date: start },
      ],
      schedules: { items: [], limits: { Продукты: 20000 }, target: 0 },
    },
  });
  // First lose the receipt after Rust commits. Then interrupt a different
  // purchase before it reaches Rust, so the browser must replay it once.
  const opening = (await dash()).day_budget;
  const sends = [],
    status = [];
  await page.route("**/api/v1/transactions?*", async (route) => {
    const r = route.request();
    sends.push([r.postData(), r.headers()["idempotency-key"]]);
    if (sends.length === 1) expect((await route.fetch()).status()).toBe(200);
    if (sends.length < 3) return route.abort("connectionreset");
    await route.continue();
  });
  await page.route("**/api/v1/requests/*", async (route) => {
    const res = await route.fetch();
    status.push((await res.json()).version);
    await route.fulfill({ response: res });
  });
  await page.goto(new URL(endpoint).origin);
  for (let index = 1; index <= 2; index++) {
    await page.locator(".square.add").click();
    const form = page.getByRole("dialog");
    await form.getByLabel("Сумма ₽", { exact: true }).fill("35,42");
    await form.getByText("Продукты", { exact: true }).first().click();
    await form.getByText("Добавить расход").click();
    await expect(form).toBeHidden();
    const q=(await dash()).day_budget;
    expect(q.limit).toBe(opening.limit);
    expect(q.spent).toBe(3542*index);
    expect(q.remaining).toBe(Math.max(0,opening.limit-q.spent));
    await expect(page.locator(".day-meter")).toContainText(q.usage+"%");
    await page.locator("nav button").nth(1).click();
    await expect(page.locator(".record")).toHaveCount(index);
    const result = await dash();
    expect(result.rows).toHaveLength(index);
    expect(result.gross).toBe(3542 * index);
    await page.locator("nav button").first().click();
  }
  expect(sends).toHaveLength(3);
  expect(sends[1]).toEqual(sends[2]);
  expect(sends.every(([, key]) => Boolean(key))).toBe(true);
  expect(sends[0][1]).not.toBe(sends[1][1]);
  expect(status).toEqual([first.version + 2, null]);
  const editFirst = async()=>{
    await page.locator("nav button").nth(1).click();
    await page.locator(".record").first().click();
    return page.getByRole("dialog");
  };
  const checkSpent = async(spent)=>{
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.locator("nav button").first().click();
    const q=(await dash()).day_budget;
    expect(q.limit).toBe(opening.limit);
    expect(q.spent).toBe(spent);
    await expect(page.locator(".day-meter")).toContainText(q.usage+"%");
  };
  const edit=await editFirst();
  await edit.getByLabel("Сумма ₽",{exact:true}).fill("45,42");
  await edit.getByText("Сохранить",{exact:true}).click();
  await checkSpent(8084);
  const remove=await editFirst();
  await remove.getByText("Сведения и удаление").click();
  page.once("dialog", async (dialog)=>dialog.accept());
  await remove.getByText("Удалить операцию").click();
  await checkSpent(3542);
  console.log(
    "PASS Chromium with real Rust API: loss after and before commit, two distinct expenses",
  );
} finally {
  await browser.close();
}
