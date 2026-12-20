import { loadApp } from "../tests/browser/load.mjs";
import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import checkLayout from "../tests/responsive.mjs";

// Each viewport gets its own Playwright context, timeout and failure trace.
function layoutCase(width, height, style, theme) {
  const name = theme ? style + "-" + theme : "layout " + style;
  test.describe(name + " " + width, () => {
    test.use({
      viewport: { width, height },
      hasTouch: width < 741,
      isMobile: width < 741,
      reducedMotion: "reduce",
    });
    test("screens and controls", async ({ page }) => {
      const result = await checkLayout(page, style, theme);
      if (width === 1893) expect(result.cases).toBe(220);
      if (theme) {
        expect(result.tested).toBeGreaterThan(0);
        expect(result.captures).toBeGreaterThan(0);
      }
    });
  });
}

for (const style of ["classic", "manga"]) {
  for (const theme of ["light", "dark"]) {
    layoutCase(1536, 920, style, theme);
    layoutCase(360, 800, style, theme);
  }
}

layoutCase(360, 800, "classic");
layoutCase(1893, 942, "classic");
layoutCase(320, 680, "manga");
layoutCase(390, 844, "manga");
layoutCase(1366, 768, "manga");

test("incompatible dashboard, connection loss and recovery", async ({
  page,
}) => {
  const report = JSON.parse(
    readFileSync(
      new URL("../fixtures/api/before.json", import.meta.url),
      "utf8",
    ),
  );
  let state = "old";
  await page.route("**/api/v1/dashboard*", (route) => {
    if (state === "offline") return route.abort("connectionreset");
    const json = { ...report };
    if (state === "old") delete json.day_budget;
    return route.fulfill({ json });
  });
  await loadApp(page);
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
  await loadApp(page);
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

test("today keeps six amounts visible across widths and respects privacy", async ({
  page,
}) => {
  const budget = JSON.parse(
    readFileSync(new URL("../fixtures/api/before.json", import.meta.url)),
  );
  Object.assign(budget, {
    card: 200000,
    capital: 8000000,
    total: 8200000,
    reserve: 5000000,
    salary: "2027-01-02",
    goals: [
      { id: "loan", name: "На кредит", amount: 6000000, balance: 5000000 },
    ],
  });
  Object.assign(budget.day_budget, {
    days: 14,
    pending: 1200000,
    balance: 2000000,
    limit: 142857,
    remaining: 142857,
  });
  await page.route("**/api/v1/**", (route) => route.fulfill({ json: budget }));
  await page.setViewportSize({ width: 390, height: 844 });
  await loadApp(page);
  const overview = page.locator(".day-card");
  await expect(overview.locator(".daily-caption")).toHaveText(
    "До зарплаты 14 дней",
  );
  await expect(overview.locator(".figures em")).toHaveText("1 428,57 ₽");
  const totals = overview.locator(".budget-strip .line");
  for (const [label, amount] of [
    ["На картах", "2 000 ₽"],
    ["На накопительных", "80 000 ₽"],
    ["Резерв на кредит", "50 000 ₽"],
    ["Обязательные платежи", "12 000 ₽"],
    ["Доступно до зарплаты", "20 000 ₽"],
  ]) {
    const cell = totals.filter({ hasText: label });
    await expect(cell.locator("b")).toHaveText(amount);
    await expect(cell).toBeInViewport();
  }
  await totals.filter({ hasText: "Резерв на кредит" }).click();
  await expect(page.getByRole("dialog")).toContainText("Мой резерв");
  await page.keyboard.press("Escape");
  await page.locator(".forecast-panel summary").click();
  await expect(page.locator(".forecast-panel .line").first()).toBeVisible();
  await page.getByTitle("Приватность").click();
  await expect(page.locator(".home")).not.toContainText("₽");
  await expect(page.locator(".day-track")).toHaveCount(0);
  await page.getByTitle("Приватность").click();
  await page.getByRole("button", { name: /Выбрать месяц/ }).click();
  await expect(page.locator("#pick-month .month")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 940 });
  await expect(page.locator(".budget-strip")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator(".budget-strip")).toBeVisible();
});

const sampleReport = () =>
  JSON.parse(
    readFileSync(new URL("../fixtures/api/after.json", import.meta.url)),
  );

test("closed month keeps its balances when another account is added", async ({
  page,
}) => {
  const d = sampleReport();
  d.plan.closed = true;
  d.server_date = "2027-01-03";
  d.book.accounts.unshift({ id: "new", name: "Новый счёт", kind: "cash" });
  await page.route("**/api/v1/**", (route) => route.fulfill({ json: d }));
  await loadApp(page);
  await page.locator("nav button").last().click();
  await expect(page.getByRole("button", { name: /Новый счёт/ })).toContainText(
    "Неизвестно",
  );
  await expect(page.getByRole("button", { name: /Test/ })).toContainText(
    "964,58",
  );
});

test("an older reconciliation preview cannot confirm a changed balance", async ({
  page,
}) => {
  const d = sampleReport();
  let respond;
  const delayed = new Promise((resolve) => {
    respond = resolve;
  });
  await page.route("**/api/v1/**", async (route) => {
    if (route.request().url().includes("reconcile/preview")) await delayed;
    await route.fulfill({ json: d });
  });
  await loadApp(page);
  await page.locator("nav button").last().click();
  await page.getByText("Сверить счета и резерв").click();
  const field = page.getByLabel("Test ₽");
  await field.fill("100");
  const request = page.waitForRequest("**/reconcile/preview*");
  await page.getByText("Проверить расчёт").click();
  await request;
  await field.fill("200");
  respond();
  const preview = page.getByRole("button", { name: "Проверить расчёт" });
  await expect(preview).toBeEnabled();
  await preview.click();
  await expect(page.getByText("Подтвердить сверку")).toBeEnabled();
});

test("a failed background refresh keeps the purchase draft usable", async ({
  page,
}) => {
  const d = sampleReport();
  let offline = false;
  await page.clock.install();
  await page.route("**/api/v1/**", (route) =>
    offline ? route.abort("connectionreset") : route.fulfill({ json: d }),
  );
  await loadApp(page);
  await page.locator(".square.add").click();
  const amount = page.getByLabel("Сумма ₽", { exact: true });
  await amount.fill("123,45");
  offline = true;
  await page.clock.fastForward(61000);
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "Не удалось обновить",
  );
  await expect(amount).toHaveValue("123,45");
  offline = false;
  await page.getByRole("dialog").getByText("Повторить").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveCount(0);
  await expect(amount).toHaveValue("123,45");
});

test("removing a receipt split saves a single category", async ({ page }) => {
  const d = sampleReport();
  d.rows[0].parts = [
    { amount: 1500, category: "Продукты" },
    { amount: 2042, category: "Быт" },
  ];
  await page.route("**/api/v1/**", (route) => route.fulfill({ json: d }));
  await loadApp(page);
  await page.locator("nav button").nth(1).click();
  await page.locator(".record").click();
  await page.getByText("Чек и накопления").click();
  await page.getByLabel("Разделить чек").uncheck();
  const request = page.waitForRequest("**/api/v1/transactions/*");
  await page.getByText("Сохранить", { exact: true }).click();
  expect((await request).postDataJSON().data.parts).toEqual([]);
});

test("an expired session clears the report even if the next request fails", async ({
  page,
}) => {
  let state = "ok";
  await page.clock.install();
  await page.route("**/api/v1/**", (route) => {
    if (state === "offline") return route.abort("connectionreset");
    if (state === "expired") return route.fulfill({ status: 401, json: {} });
    return route.fulfill({ json: sampleReport() });
  });
  await loadApp(page);
  await page.locator(".square.add").click();
  await page.getByLabel("Сумма ₽", { exact: true }).fill("123,45");
  state = "expired";
  await page.clock.fastForward(61000);
  await expect(page.getByLabel("Пароль владельца")).toBeVisible();
  await expect(page.locator(".home")).toHaveCount(0);
  state = "offline";
  await page.evaluate(() => {
    window.dispatchEvent(new Event("offline"));
    window.dispatchEvent(new Event("online"));
  });
  await expect(page.getByRole("main").getByRole("alert")).toHaveText(
    "Нет подключения к серверу",
  );
  await expect(page.locator(".home")).toHaveCount(0);
});

test("inclusion in the reconciled balance is specific to the date and account", async ({
  page,
}) => {
  const d = sampleReport();
  d.book.accounts[0].checked = d.server_date;
  await page.route("**/api/v1/**", (route) => route.fulfill({ json: d }));
  await loadApp(page);
  await page.locator(".square.add").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Сумма ₽", { exact: true }).fill("1");
  await dialog.getByLabel("Уже входит в остаток на дату сверки").check();
  await dialog.locator(".purchase-options summary").click();
  await dialog.getByLabel("Дата", { exact: true }).fill("2026-12-01");
  const request = page.waitForRequest("**/api/v1/transactions?*");
  await dialog.getByText("Добавить расход").click();
  expect((await request).postDataJSON().data.after_check).toBe(true);
});

test("quick start requires one balance and previews before creating", async ({
  page,
}) => {
  const setup = JSON.parse(
    readFileSync(new URL("../fixtures/api/setup.json", import.meta.url)),
  );
  let created;
  const previews = [];
  await page.route("**/api/v1/**", (route) => {
    const request = route.request();
    if (request.url().includes("setup/preview")) {
      previews.push(request.postDataJSON().data);
      return route.fulfill({ json: sampleReport() });
    }
    if (request.url().includes("/setup?")) {
      created = request.postDataJSON().data;
      return route.fulfill({ json: { version: 1 } });
    }
    return route.fulfill({ json: created ? sampleReport() : setup });
  });
  await loadApp(page);
  await page.getByLabel("Основная карта ₽").fill("1200,50");
  await page.getByText("Подробная настройка").click();
  await expect(page.getByLabel("Основная карта ₽")).toHaveValue("1200,50");
  await page.getByLabel("Вторая карта ₽").fill("300");
  await page.getByText("Быстрый старт").click();
  await page.getByText("Рассчитать лимит").click();
  await expect(page.getByText("Создать бюджет")).toBeVisible();
  expect(created).toBeUndefined();
  await page.getByLabel("Оставить в резерве ₽").fill("100");
  await page.getByText("Рассчитать лимит").click();
  await page.getByText("Создать бюджет").click();
  await expect(page.locator(".home")).toBeVisible();
  expect(created).toEqual(previews[1]);
  expect(created.accounts).toHaveLength(1);
  expect(created.accounts[0]).toMatchObject({
    id: "t",
    opening: 120050,
    checked: setup.today,
  });
  expect(created.reserve).toBe(10000);
});

test("expense chart compares days and shows refunds, empty months and privacy", async ({
  page,
}) => {
  const sample = JSON.parse(
    readFileSync(new URL("../fixtures/api/comparison.json", import.meta.url)),
  );
  const empty = {
    ...sample.comparison,
    daily: [0],
    gross: 0,
    spent: {},
    activity: false,
  };
  await page.route("**/api/v1/**", (route) => {
    const url = new URL(route.request().url());
    const comparison =
      url.searchParams.get("compare") === "2026-10"
        ? { selected: empty, comparison: empty }
        : sample;
    return route.fulfill({
      json: url.pathname.endsWith("/comparison") ? comparison : sampleReport(),
    });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await loadApp(page);
  await page.locator("nav button").last().click();
  await page.getByTitle("Приватность").click();
  await page.getByText("Отчёты", { exact: true }).click();
  await expect(page.locator(".analytics")).toHaveCount(0);
  await page.getByText("Показать суммы").click();
  await expect(page.locator(".trend .legend")).toContainText("4 935 ₽");
  await expect(page.locator(".ring")).toBeVisible();
  await page.getByRole("button", { name: "По дням", exact: true }).click();
  await page.getByRole("slider").press("ArrowLeft");
  await expect(page.locator(".trend .legend")).toContainText("−50 ₽");
  await page.getByRole("button", { name: "Календарь", exact: true }).click();
  await page.locator(".heatmap button").nth(4).click();
  await expect(page.locator(".trend .legend")).toContainText("1 200 ₽");
  await page.getByLabel("Сравнить с периодом").fill("");
  await expect(page.locator(".trend")).toHaveCount(0);
  await expect(page.getByText(/Выберите месяц с января/)).toBeVisible();
  await page.getByLabel("Сравнить с периодом").fill("2026-10");
  await expect(page.getByText("Пока нет расходов")).toBeVisible();
  await expect(page.locator(".plot")).toHaveCount(0);
});

test("monthly report, capital points and a payment across the month boundary", async ({
  page,
}) => {
  const d = sampleReport();
  d.upcoming = [
    { id: "loan", days: 1, date: "2027-01-01", name: "Кредит", left: 240055 },
    {
      id: "late",
      days: 6,
      date: "2027-01-06",
      name: "Платёж позже",
      left: 25000,
    },
  ];
  const sample = JSON.parse(
    readFileSync(new URL("../fixtures/api/comparison.json", import.meta.url)),
  );
  await page.route("**/api/v1/**", (r) => {
    const url = r.request().url();
    if (url.includes("monthly.pdf"))
      return r.fulfill({ contentType: "application/pdf", body: "%PDF-1.7" });
    return r.fulfill({ json: url.includes("/comparison?") ? sample : d });
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await loadApp(page);
  await page.locator(".bell").click();
  await expect(page.getByText("Завтра · Кредит")).toBeVisible();
  await expect(page.getByText("Платёж позже")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.locator("nav button").last().click();
  await page.getByText("Отчёты", { exact: true }).click();
  await expect(page.locator(".shops")).toContainText("Городской рынок");
  await expect(page.locator(".wealth-chart button")).toHaveCount(12);
  await expect(page.locator(".wealth-chart button i").first()).toBeVisible();
  await expect(page.locator(".wealth-chart button i").last()).toBeVisible();
  await page.locator(".wealth-chart button").first().click();
  await expect(page.locator(".wealth-summary")).toContainText("97 000 ₽");
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Скачать отчёт за месяц в PDF" })
    .click();
  expect((await download).suggestedFilename()).toBe("catyq-2026-12.pdf");
});

test("browser reminders are opt-in, private and deduplicated", async ({
  page,
}) => {
  const d = sampleReport();
  d.upcoming = [
    {
      id: "sensitive",
      days: 1,
      date: "2026-12-20",
      name: "Кредит",
      left: 240055,
    },
  ];
  await page.route("**/api/v1/**", (r) => r.fulfill({ json: d }));
  await page.addInitScript(() => {
    window.Notification = class {
      static permission = "granted";
      static requestPermission() {
        return Promise.resolve("granted");
      }
      constructor(name, options) {
        localStorage.setItem(
          "mock-events",
          (localStorage.getItem("mock-events") || "") + options.body,
        );
      }
      close() {}
    };
  });

  const notifications = () =>
    page.evaluate(() => localStorage.getItem("mock-events"));

  await loadApp(page);
  await page.locator(".bell").click();
  expect(await notifications()).toBe(null);
  await page.getByText("Напоминания в браузере").click();
  const body = "Проверьте платежи на сегодня и завтра";
  await expect.poll(notifications).toBe(body);
  await loadApp(page, { reload: true });
  await page.locator(".bell").click();
  await expect(page.getByText("Завтра · Кредит")).toBeVisible();
  expect(await notifications()).toBe(body);
});

test("undo shows the latest change and writes only on confirmation", async ({
  page,
}) => {
  const before = JSON.parse(
    readFileSync(new URL("../fixtures/api/before.json", import.meta.url)),
  );
  const after = sampleReport();
  const writes = [];
  await page.route("**/api/v1/**", (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.endsWith("/dashboard"))
      return route.fulfill({
        json: writes.length ? { ...before, version: 3 } : after,
      });
    if (path.endsWith("/undo")) {
      writes.push({
        body: req.postDataJSON(),
        key: req.headers()["idempotency-key"],
      });
      return route.fulfill({ json: { version: 3 } });
    }
    return route.fulfill({ json: {} });
  });
  await loadApp(page);
  await page.locator("nav button").last().click();
  const undo = page.getByRole("button", {
    name: /Отменить последнее действие/,
  });
  await undo.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Test shop");
  await expect(dialog).toContainText("964,58 ₽ → 1 000 ₽");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(writes).toHaveLength(0);
  await undo.click();
  await dialog.getByRole("button", { name: "Подтвердить отмену" }).click();
  await expect(undo).toBeDisabled();
  expect(writes).toEqual([
    { body: { version: 2, data: {} }, key: expect.any(String) },
  ]);
});
