import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import checkLayout from "../tests/responsive.mjs";

for (const mode of [
  "layout",
  "classic-light",
  "classic-dark",
  "manga-light",
  "manga-dark",
]) {
  test(mode, async ({ page }) => {
    await page.goto("about:blank#" + mode);
    const { cases, counts } = await checkLayout(page);
    if (mode === "layout") expect(cases).toBe(220);
    console.log(mode, counts);
  });
}

test("incompatible dashboard, connection loss and recovery", async ({ page }) => {
  const report = JSON.parse(
    readFileSync(new URL("../fixtures/api/before.json", import.meta.url), "utf8"),
  );
  let state = "old";
  await page.route("**/api/v1/dashboard*", (route) => {
    if (state === "offline") return route.abort("connectionreset");
    const json = { ...report };
    if (state === "old") delete json.day_budget;
    return route.fulfill({ json });
  });
  await page.goto("/");
  const retry = page.getByRole("button", { name: "Повторить" });
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("Не удалось прочитать данные бюджета");
  state = "offline";
  await retry.click();
  await expect(alert).toHaveText("Нет подключения к серверу");
  state = "current";
  await retry.click();
  await expect(page.locator(".home")).toBeVisible();
});

test("one expense after a lost response", async ({ page }) => {
  const example = (name) =>
    JSON.parse(
      readFileSync(
        new URL("../fixtures/api/" + name + ".json", import.meta.url),
      ),
    );
  const expense = example("expense");
  const writes = [];
  const lookups = [];
  await page.route("**/api/v1/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.slice("/api/v1/".length);
    if (path === "dashboard")
      return route.fulfill({
        json: example(writes.length ? "after" : "before"),
      });
    if (path === "transactions") {
      writes.push({
        body: request.postDataJSON(),
        key: request.headers()["idempotency-key"],
      });
      return route.abort("connectionreset");
    }
    if (path.startsWith("requests/")) {
      lookups.push(path);
      return route.fulfill({ json: example("receipt") });
    }
    return route.fulfill({ json: {} });
  });
  await page.goto("/");
  await page.locator(".square.add").click({ timeout: 10000 });
  const form = page.getByRole("dialog");
  await form.getByLabel("Сумма ₽", { exact: true }).fill("35,42");
  await form.getByText("Продукты", { exact: true }).first().click();
  await form.locator(".purchase-options summary").click();
  await form.getByLabel("Дата", { exact: true }).fill(expense.data.date);
  await form.getByLabel("Описание", { exact: true }).fill(expense.data.name);
  await form.getByText("Добавить расход").click();
  await expect(form).toBeHidden();
  await page.locator("nav button").nth(1).click();
  await expect(page.locator(".record")).toHaveCount(1);
  await expect(page.locator(".record")).toContainText(expense.data.name);
  expect(writes).toMatchObject([{ body: expense, key: expect.any(String) }]);
  expect(lookups).toEqual(["requests/" + writes[0].key]);
});

test("today adapts balances, forecast, privacy and the month menu", async ({
  page,
}) => {
  const budget = JSON.parse(
    readFileSync(new URL("../fixtures/api/before.json", import.meta.url)),
  );
  await page.route("**/api/v1/**", (route) => route.fulfill({ json: budget }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const balances = page.locator(".balance-panel");
  await expect(balances.locator("summary")).toBeVisible();
  await expect(page.locator(".budget-strip")).toBeHidden();
  await balances.locator("summary").click();
  await expect(page.locator(".budget-strip")).toBeVisible();
  await page.locator(".forecast-panel summary").click();
  await expect(page.locator(".forecast-panel .line").first()).toBeVisible();
  await page.getByTitle("Приватность").click();
  await expect(page.locator(".home")).not.toContainText("₽");
  await expect(page.locator(".day-track")).toHaveCount(0);
  await page.getByTitle("Приватность").click();
  await page.getByRole("button", { name: /Выбрать месяц/ }).click();
  await expect(page.locator("#pick-month .month")).toBeVisible();
  await page.keyboard.press("Escape");
  await balances.locator("summary").click();
  await page.setViewportSize({ width: 1440, height: 940 });
  await expect(page.locator(".budget-strip")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".budget-strip")).toBeHidden();
});
