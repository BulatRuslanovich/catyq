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
    const q = (await dash()).day_budget;
    expect(q.limit).toBe(opening.limit);
    expect(q.spent).toBe(3542 * index);
    expect(q.remaining).toBe(Math.max(0, opening.limit - q.spent));
    await expect(page.locator(".day-meter")).toContainText(q.usage + "%");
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

  const editFirst = async () => {
    await page.locator("nav button").nth(1).click();
    await page.locator(".record").first().click();
    return page.getByRole("dialog");
  };

  const checkSpent = async (spent) => {
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.locator("nav button").first().click();
    const q = (await dash()).day_budget;
    expect(q.limit).toBe(opening.limit);
    expect(q.spent).toBe(spent);
    await expect(page.locator(".day-meter")).toContainText(q.usage + "%");
  };

  const edit = await editFirst();
  await edit.getByLabel("Сумма ₽", { exact: true }).fill("45,42");
  await edit.getByText("Сохранить", { exact: true }).click();
  await checkSpent(8084);
  const remove = await editFirst();
  await remove.getByText("Сведения и удаление").click();
  page.once("dialog", async (dialog) => dialog.accept());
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
  await expect(copy.getByLabel("Сумма ₽", { exact: true })).toHaveValue(
    "35,42",
  );
  await copy.getByText("Добавить расход").click();
  await checkSpent(7084);
  const repeated = await dash();
  expect(repeated.rows).toHaveLength(2);
  expect(repeated.rows[0].id).not.toBe(repeated.rows[1].id);
  await page.locator(".expenses summary").click();
  await page.getByText("Аналитика расходов").click();
  await expect(page.locator(".summary-stats em")).toHaveText("70,84 ₽");
  await page.getByRole("button", { name: "Календарь", exact: true }).click();
  await expect(page.locator(".heatmap button").last()).toHaveAccessibleName(
    /70,84/,
  );
  await page.reload();
  const dialog = page.getByRole("dialog");

  const shortcut = async (label) => {
    await expect(dialog).toBeHidden();
    await page
      .locator(".budget-links")
      .getByText(label, { exact: true })
      .click();
  };

  const press = (label) => dialog.getByText(label, { exact: true }).click();

  const confirm = async (label) => {
    const version = (await dash()).version;
    await press("Посмотреть расчёт");
    await expect(dialog.getByText("После сохранения")).toBeVisible();
    expect((await dash()).version).toBe(version);
    await press(label);
    await expect(dialog).toBeHidden();
    return dash();
  };

  await shortcut("Резерв");
  await press("Добавить накопительный счёт");
  await dialog.getByLabel("Полный остаток сегодня ₽").fill("80000");
  await press("Сохранить");
  await shortcut("Резерв");
  const saving = (await dash()).book.accounts.find(
    (a) => a.kind === "saving",
  ).id;
  await dialog.getByLabel("Где лежит резерв").selectOption(saving);
  await dialog.getByLabel("Весь резерв ₽").fill("50000");
  const reserved = await confirm("Сохранить резерв");
  expect(reserved.book.reserve_account).toBe(saving);
  expect(reserved.total).toBe(repeated.total + 8000000);
  expect(reserved.reserve).toBe(5000000);
  const next = new Date(reserved.today);
  next.setUTCDate(5);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const payday = next.toISOString().slice(0, 10);
  await shortcut("Зарплата");
  await dialog.getByLabel("Сколько придёт ₽").fill("60000");
  await dialog.getByLabel("Когда придёт зарплата").fill(payday);
  const salary = await confirm("Добавить в план");
  expect(salary.salary).toBe(payday);
  expect(salary.total).toBe(reserved.total);
  await shortcut("Платежи");
  await press("Добавить платёж");
  await dialog.getByLabel("Что нужно оплатить").fill("Взнос");
  await dialog.getByLabel("Сумма платежа ₽").fill("4000");
  const planned = await confirm("Добавить в план");
  expect(planned.day_budget.pending).toBe(salary.day_budget.pending + 400000);
  await shortcut("Резерв");
  await press("Досрочное погашение");
  await dialog.getByLabel("Досрочный взнос ₽").fill("10000");
  const paid = await confirm("Подтвердить погашение");
  expect(paid.total).toBe(planned.total - 1000000);
  expect(paid.reserve).toBe(4000000);
  expect(paid.gross).toBe(planned.gross + 1000000);
  for (const key of ["spent", "limit", "remaining", "pending"])
    expect(paid.day_budget[key]).toBe(planned.day_budget[key]);

  await shortcut("Как вести бюджет");
  await press("Загрузить выписку");
  const date = paid.today.split("-").reverse().join(".");
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "card.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Дата;Сумма;Описание;ID\n" +
        date +
        ";3000;Пополнение;transfer\n" +
        date +
        ";-800;Продукты;purchase\n",
    ),
  });
  await press("Проверить");
  await dialog
    .locator("select")
    .filter({ hasText: "С накопительного" })
    .selectOption("saving:" + saving);
  for (const row of ["Пополнение", "Продукты"])
    await dialog
      .locator("label.check")
      .filter({ hasText: row })
      .locator("input")
      .uncheck();
  await press("Применить");
  await expect(dialog).toBeHidden();
  const imported = await dash();
  expect(imported.reserve).toBe(paid.reserve);
  expect(imported.total).toBe(paid.total - 80000);
  expect(imported.card).toBe(paid.card + 220000);
  expect(imported.balances.find((a) => a.id === saving).balance).toBe(6700000);
  expect(imported.day_budget.spent).toBe(paid.day_budget.spent + 80000);
  expect(imported.gross).toBe(paid.gross + 80000);
  expect(imported.rows.find((t) => t.amount === 300000)).toMatchObject({
    kind: "transfer",
    peer: saving,
  });
  await page.locator("nav button").first().click();
  await shortcut("Как вести бюджет");
  await press("С накопительного на карту");
  await expect(dialog.getByLabel("Куда пришли")).toHaveValue("t");
  await expect(dialog.getByLabel("Откуда перевели")).toHaveValue(saving);
  await dialog.getByLabel("Сумма ₽", { exact: true }).fill("600");
  await press("Сохранить");
  await expect(dialog).toBeHidden();
  const manual = await dash();
  expect(manual.total).toBe(imported.total);
  expect(manual.card).toBe(imported.card + 60000);
  await shortcut("Как вести бюджет");
  await press("Загрузить выписку");
  await dialog.locator('input[type="file"]').setInputFiles({
    name: "next.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "Дата;Сумма;Описание;ID\n" + date + ";600;Пополнение;transfer2\n",
    ),
  });
  await press("Проверить");
  await dialog
    .locator("select")
    .filter({ hasText: "Оставить существующую" })
    .selectOption("skip");
  await press("Применить");
  await expect(dialog).toBeHidden();
  const merged = await dash();
  expect(merged.total).toBe(manual.total);
  expect(merged.card).toBe(manual.card);
  expect(merged.rows).toHaveLength(manual.rows.length);
  expect(merged.day_budget.spent).toBe(manual.day_budget.spent);
  const existing = merged.rows.find((t) => t.from_reserve).id;

  const payment = async (before, undo) => {
    const res = await page.request.post(endpoint + "loan-payment", {
      data: { version: before.version, data: { existing, undo } },
      headers: { "X-Catyq": "1", "Idempotency-Key": crypto.randomUUID() },
    });
    expect(res.status()).toBe(200);
    const after = await dash();
    expect(after.rows).toHaveLength(before.rows.length);
    expect(after.total).toBe(before.total);
    return after;
  };

  const undone = await payment(merged, true);
  expect(undone.reserve).toBe(5000000);
  const restored = await payment(undone, false);
  expect(restored.reserve).toBe(merged.reserve);
  expect(restored.day_budget).toEqual(merged.day_budget);
  await page.reload();
  await shortcut("Резерв");
  await press("Финансовая подушка");
  await dialog.getByLabel("Финансовая подушка ₽").fill("25000");
  await press("+ Своя цель");
  await dialog.getByLabel("Название цели").last().fill("Отпуск");
  await dialog.getByLabel("Отпуск ₽").fill("16000");
  await expect(dialog.locator(".reserve-goals")).toContainText("Сверх резерва");
  await press("Посмотреть расчёт");
  await expect(page.getByText(/Сумма по целям больше резерва/)).toBeVisible();
  await dialog.getByLabel("Отпуск ₽").fill("15000");
  const divided = await confirm("Сохранить резерв");
  expect(divided.unassigned).toBe(0);
  expect(divided.reserve).toBe(restored.reserve);
  expect(divided.day_budget).toEqual(restored.day_budget);
  const vacation = divided.goals.find((g) => g.name === "Отпуск").id;
  await shortcut("Резерв");
  await press("Расход из резерва");
  await dialog.getByLabel("Из какой части резерва").selectOption(vacation);
  await dialog
    .getByLabel("Есть ли списание в операциях?")
    .selectOption(divided.rows.find((t) => t.amount === -80000).id);
  const used = await confirm("Подтвердить расход");
  expect(used.rows).toHaveLength(divided.rows.length);
  expect(used.total).toBe(divided.total);
  expect(used.reserve).toBe(3920000);
  expect(used.goals.find((g) => g.id === vacation).balance).toBe(1420000);
  expect(used.day_budget.spent).toBe(divided.day_budget.spent - 80000);
  await shortcut("Резерв");
  await dialog.getByLabel("Отпуск ₽").fill("14000");
  const changed = await confirm("Сохранить резерв");
  expect(changed.unassigned).toBe(20000);
  expect(changed.goals.find((g) => g.id === vacation).allocated).toBe(1480000);
  await shortcut("Резерв");
  await press("Расход из резерва");
  await dialog.getByLabel("На что потратили").fill("Билеты");
  await dialog.getByLabel("Сумма расхода ₽").fill("400");
  await press("Посмотреть расчёт");
  await expect(
    page.getByText(/Не хватает нераспределённых денег/),
  ).toBeVisible();
  await dialog.getByLabel("Из какой части резерва").selectOption(vacation);
  const tickets = await confirm("Подтвердить расход");
  expect(tickets.total).toBe(changed.total - 40000);
  expect(tickets.reserve).toBe(changed.reserve - 40000);
  expect(tickets.day_budget.remaining).toBe(changed.day_budget.remaining);
  expect(
    tickets.goals.find((g) => g.name === "Финансовая подушка").balance,
  ).toBe(2500000);
  const ticketId = tickets.rows.find((t) => t.name === "Билеты").id;
  const undoReserve = await page.request.post(endpoint + "reserve-expense", {
    data: {
      version: tickets.version,
      data: { existing: ticketId, undo: true },
    },
    headers: { "X-Catyq": "1", "Idempotency-Key": crypto.randomUUID() },
  });
  expect(undoReserve.status()).toBe(200);
  const reverted = await dash();
  expect(reverted.total).toBe(tickets.total);
  expect(reverted.reserve).toBe(changed.reserve);
  expect(reverted.goals.find((g) => g.id === vacation).balance).toBe(1400000);
  expect(reverted.day_budget.spent).toBe(changed.day_budget.spent + 40000);
  expect(reverted.rows.find((t) => t.id === ticketId)).toMatchObject({
    goal: "",
    funded: 0,
  });
  console.log(
    "PASS mixed reserve, existing and new purchases, overspending protection",
  );
  console.log("PASS salary, bill, reserve payment and card-only statement");
  console.log(
    "PASS Chromium with real Rust API: quick start, lost responses, edit, delete, split, merge, repeat and analytics",
  );
} finally {
  await browser.close();
}
