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
    if (mode === "layout") expect(cases).toBe(210);
    console.log(mode, counts);
  });
}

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
  await page.goto("http://127.0.0.1:8795/");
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
