import { chromium, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { testConfig } from "../tests/test-api.mjs";
import { checkResponse } from "../tests/contract.mjs";

const { endpoint, password } = testConfig();
const url = new URL(endpoint);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.setDefaultTimeout(20000);

const field = (name) => page.getByLabel(name, { exact: true });

const press = (name) => page.getByRole("button", { name }).click();

const dashboard = async () => {
  const d = await (await page.request.get(endpoint + "dashboard")).json();
  checkResponse("GET", "dashboard", 200, d);
  return d;
};

try {
  await page.goto(url.origin);
  await field("Пароль владельца").fill(password);
  await press("Войти");
  await press("Подробная настройка");
  await field("Основная карта ₽").fill("502");
  await field("Вторая карта ₽").fill("0");
  await field("Накопительный счёт ₽").fill("100500");
  await field("Наличные ₽").fill("0");
  await field("Оставить в резерве ₽").fill("80000");
  const first = await dashboard();
  expect(first.setup).toBe(true);
  await press("Перейти к бюджету");
  for (const [index, sum] of [
    "45000",
    "35000",
    "8000",
    "30000",
    "6000",
    "500",
  ].entries()) {
    await page
      .locator(".plan-entry")
      .nth(index)
      .locator("input")
      .first()
      .fill(sum);
  }
  const last = new Date(
    Date.UTC(+first.today.slice(0, 4), +first.today.slice(5, 7), 0),
  )
    .toISOString()
    .slice(0, 10);
  for (const i of [2, 3, 4]) await field("Дата").nth(i).fill(last);
  for (const i of [0, 1, 3, 5]) await page.getByRole("checkbox").nth(i).check();
  await field("Продукты ₽").fill("12000");
  await field("Топливо ₽").fill("5600");
  await press("Проверить расчёт");
  await expect(page.locator(".result")).toContainText("23 002 ₽", {
    timeout: 15000,
  });
  expect((await dashboard()).setup).toBe(true);
  await press("Создать бюджет");
  await page.locator(".home").waitFor();
  const d = await dashboard();
  expect(d).toMatchObject({
    total: 10100200,
    card: 50200,
    available: 1500200,
    forecast: 2300200,
    free: 540200,
  });
  expect(d.daily).toEqual(Math.floor(2300200 / d.days));
  expect(d.salary_daily).toEqual(Math.floor(2300200 / (d.days + 3)));
  expect(d.day_budget.remaining).toBe(d.day_budget.limit);
  expect(d.day_budget.days).toBe(d.salary_days);
  await expect(page.locator(".budget-strip")).toContainText("502 ₽");
  await page.screenshot({
    path: "output/playwright/balances.png",
    fullPage: true,
  });
  await press("Как посчитано");
  await expect(page.getByRole("dialog")).toContainText("80 000 ₽");
  await page.keyboard.press("Escape");
  const serial = process.env.CATYQ_TEST_EMULATOR;

  const adb = (...args) =>
    execFileSync("adb", ["-s", serial, ...args], {
      encoding: "utf8",
      timeout: 180000,
    });

  const port = "tcp:" + url.port;
  if (serial) {
    expect(serial).toMatch(/^emulator-\d+$/);
    adb("reverse", port, port);
    try {
      const result = adb(
        "shell",
        "am",
        "instrument",
        "-w",
        "-e",
        "class",
        "ru.catyq.app.BalanceTest#sharedBudget",
        "-e",
        "budgetPort",
        url.port,
        "-e",
        "budgetPassword",
        password,
        "-e",
        "daily",
        String(d.day_budget.remaining),
        "-e",
        "salary",
        d.salary,
        "-e",
        "untilPay",
        String(d.salary_daily),
        "ru.catyq.app.test/androidx.test.runner.AndroidJUnitRunner",
      );
      expect(result).toContain("OK (1 test)");
    } finally {
      adb("reverse", "--remove", port);
    }
    // The open tab must pick up the mobile change on its own.
    await expect(page.locator(".budget-strip")).toContainText("22 002 ₽", {
      timeout: 75000,
    });
    expect((await dashboard()).reserve).toBe(8100000);
    console.log("PASS Android read and reserve change reflected in Chromium");
  }
  await page.locator("nav button").last().click();
  await press("Сверить счета и резерв");
  await field("Основная карта ₽").fill("402");
  await press("Проверить расчёт");
  await expect(page.getByRole("dialog")).toContainText(
    "В банке на 100 ₽ меньше",
  );
  await press("Подтвердить сверку");
  await expect(page.getByRole("dialog")).toBeHidden();
  const reconciled = await dashboard();
  expect(reconciled.card).toBe(40200);
  if (serial) {
    adb("reverse", port, port);
    try {
      const result = adb(
        "shell",
        "am",
        "instrument",
        "-w",
        "-e",
        "class",
        "ru.catyq.app.BalanceTest#restoredBudget",
        "-e",
        "restoredDaily",
        String(reconciled.day_budget.remaining),
        "ru.catyq.app.test/androidx.test.runner.AndroidJUnitRunner",
      );
      expect(result).toContain("OK (1 test)");
      console.log(
        "PASS Android restored the browser reconciliation after process restart",
      );
    } finally {
      adb("reverse", "--remove", port);
    }
  }
  console.log("PASS balance setup, calculation, preview and reconciliation");
} finally {
  await browser.close();
}
