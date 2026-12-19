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
  await page.goto(new URL(endpoint).origin);
  await page.getByLabel("Основная карта ₽").fill("1000");
  await page.getByLabel("Оставить в резерве ₽").fill("100");
  await page.getByText("Рассчитать лимит").click();
  await expect(page.locator(".start-preview")).toContainText("900 ₽");
  expect((await dash()).setup).toBe(true);
  await page.getByText("Создать бюджет").click();
  await expect(page.locator(".home")).toBeVisible();
  expect((await dash()).book.accounts).toHaveLength(1);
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
  const split = await editFirst();
  await split.getByText("Чек и накопления").click();
  await split.getByLabel("Разделить чек").check();
  await split.getByLabel("Первая часть ₽").fill("15");
  await split.getByLabel("Категория остатка").fill("Быт");
  await split.getByText("Сохранить", { exact: true }).click();
  await checkSpent(3542);
  expect((await dash()).spent).toMatchObject({ Продукты: 1500, Быт: 2042 });
  const merge = await editFirst();
  await merge.getByText("Чек и накопления").click();
  await merge.getByLabel("Разделить чек").uncheck();
  await merge.getByText("Сохранить", { exact: true }).click();
  await checkSpent(3542);
  expect((await dash()).spent).toEqual({ Продукты: 3542 });
  await page.locator("nav button").nth(1).click();
  await page.getByTitle("Повторить").click();
  const copy = page.getByRole("dialog");
  await expect(copy.getByLabel("Сумма ₽", { exact: true })).toHaveValue("35,42");
  await copy.getByText("Добавить расход").click();
  await checkSpent(7084);
  const repeated = await dash();
  expect(repeated.rows).toHaveLength(2);
  expect(repeated.rows[0].id).not.toBe(repeated.rows[1].id);
  await page.locator(".expenses summary").click();
  await page.getByText("Аналитика расходов").click();
  await expect(page.locator(".summary-stats em")).toHaveText("70,84 ₽");
  await page.getByRole("button", { name: "Календарь", exact: true }).click();
  await expect(page.locator(".heatmap button").last()).toHaveAccessibleName(/70,84/);
  console.log(
    "PASS Chromium with real Rust API: quick start, lost responses, edit, delete, split, merge, repeat and analytics",
  );
} finally {
  await browser.close();
}
