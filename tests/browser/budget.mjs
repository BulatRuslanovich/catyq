import { readFileSync } from "node:fs";

const comparison = JSON.parse(
  readFileSync(new URL("../../fixtures/api/comparison.json", import.meta.url)),
);

export async function installBudget(page, style, theme) {
  const categories = [
    ["Продукты", 1200000, 746348],
    ["Топливо", 700000, 0],
    ["Парковки", 60000, 33243],
  ].map(([name, limit, spent]) => ({
    name,
    limit,
    spent,
    used: spent,
    left: limit - spent,
  }));
  const items = ["Автокредит", "Коммунальные услуги", "Интернет и связь"].map(
    (name, i) => ({
      name,
      id: ["loan", "home", "net"][i],
      left: [3000000, 500000, 60000][i],
      kind: "expense",
    }),
  );
  const sample = {
    version: 1,
    month: "2026-12",
    today: "2026-12-19",
    server_date: "2026-12-19",
    hour: 14,
    free: -2184750,
    cash: 123456,
    available: -1297050,
    mood: 4,
    days: 13,
    gross: 3749545,
    received: 4600000,
    average: 142500,
    capital: 9600000,
    forecast: -1297050,
    card: 123456,
    reserve: 8000000,
    total: 9723456,
    allocated: 8000000,
    salary: "2027-01-04",
    salary_daily: 0,
    day_budget: {
      days: 16,
      end: "2027-01-03",
      after_reserve: 1723456,
      pending: 3020506,
      available: -1297050,
      expected: 0,
      balance: -1297050,
      opening: -1297050,
      guide: 0,
      limit: 0,
      spent: 0,
      remaining: 0,
      over: 0,
      usage: 0,
      without_income: 0,
      tomorrow: 0,
      projected: 6702950,
      transfer: 0,
      risk: { date: "2026-12-20", amount: 1297050 },
      events: [],
      late: [],
    },
    target: 3000000,
    saved: 0,
    daily: 0,
    categories,
    items,
    rows: categories.map((c, i) => ({
      name: [
        "Супермаркет",
        "Оплата по карте на автозаправочной станции",
        "Парковка",
      ][i],
      account: "t",
      amount: -172344,
      id: "r" + i,
      category: c.name,
      kind: "expense",
      date: "2026-12-18",
    })),
    book: {
      accounts: [
        { id: "t", name: "Т-Банк", kind: "card" },
        { id: "s", name: "Накопительный счёт", kind: "saving" },
      ],
      partial: true,
      profiles: {},
      loan_payments: [],
      rules: [],
    },
    balances: [{ balance: 123456 }, { balance: 9600000 }],
    plan: { items, limits: {} },
    last_import: "2026-12-19",
    alerts: ["Проверьте даты платежей и сверку счетов", "1", "2", "3", "4"],
    projection: Array.from({ length: 13 }, (_, i) => 9600000 + i * 3000000),
    timeline: Array.from({ length: 12 }, (_, i) => ({
      month: "2027-" + String(i + 1).padStart(2, "0"),
    })),
    goals: [{ name: "Подушка", amount: 20000000, balance: 9600000, id: "g" }],
    unassigned: 0,
  };

  const payer = {
    name: "Зарплата",
    id: "salary",
    kind: "income",
    amount: 8300000,
    left: 0,
    date: "2026-12-10",
    fact: 8300000,
  };
  items.forEach((v, i) =>
    Object.assign(v, {
      amount: v.left,
      fact: 0,
      kind: "bill",
      date: "2026-12-" + (21 + i),
      dates: [],
    }),
  );
  sample.day_budget.events = items.map(({ id, name, date, left }) => ({
    id,
    name,
    date,
    amount: -left,
  }));
  items.push({ ...payer, dates: [] });
  Object.assign(sample.plan, {
    target: 3000000,
    limits: { Продукты: 1200000, Топливо: 700000, Парковки: 60000 },
  });
  Object.assign(sample.book, {
    schedules: sample.plan,
    preferences: { warn: ["Продукты"], archived: [] },
    loan_payments: [{ date: "2026-12-25", amount: 3000000 }],
    rules: [
      {
        id: "one",
        name: "Остановка у центрального вокзала",
        category: "Парковки",
        priority: 1,
      },
    ],
  });
  const spent = { Продукты: 746348, Топливо: 123000, Парковки: 33243 };
  Object.assign(sample, {
    category_names: [
      ...Object.keys(spent),
      "Быт",
      "Развлечения",
      "Интернет и мобильная связь",
    ],
    variable: 887700,
    funded: 0,
    pending: 3560000,
    expected: 4412495,
    income: 9012495,
    actual: 3749545,
    result: 850455,
    spent,
    freshness: 7,
    previous_capital: 9200000,
    two: sample.projection,
    three: sample.projection,
    imports: [
      {
        id: "i",
        account: "t",
        created: "2026-12-15",
        count: 987,
        applied: true,
      },
    ],
    alerts: [
      "Проверьте даты платежей и сверку счетов",
      "Выписка по счёту Т-Банк устарела",
    ],
    flow: Array.from({ length: 12 }, (_, i) => ({
      date: "2026-12-" + (i + 10),
      out: 850456,
      income: 540000,
      balance: 13123456,
      low: 930000,
      warnings: [],
    })),
  });
  sample.balances.forEach((v, i) =>
    Object.assign(v, { id: sample.book.accounts[i].id, difference: 0 }),
  );
  sample.timeline.forEach((v) =>
    Object.assign(v, { deposit: 3000000, purchases: 0 }),
  );
  sample.rows[0].id = "a12ec7ca-dacf-4fa7-9e90-416b2ff05cee";
  sample.rows[1].amount = -12345678;
  const batch = {
    account: "t",
    verified: true,
    id: "demo",
    income: 0,
    out: 12690366,
    period: ["2026-12-01", "2026-12-19"],
    rows: sample.rows.map((r, i) => ({
      ...r,
      page: i + 1,
      time: i ? "19:45" : "",
      candidate: "existing" + i,
      same_import: i !== 1,
      existing_name: i === 1 ? "АЗС" : r.name,
    })),
  };
  const scenario = { state: "login", today: sample.today };
  await page.route("**/api/v1/**", (r) => {
    const path = r.request().url().split("/api/v1/")[1].split("?")[0];
    if (path === "dashboard" && scenario.state === "login")
      return r.fulfill({ status: 401, json: { message: "Вход" } });
    const json =
      {
        dashboard: { ...sample, setup: scenario.state === "setup" },
        history: sample.rows.map((row, i) => ({
          current_data: row,
          version: i + 1,
          modified: "2026-12-15T12:15:00Z",
          section: "transactions",
          entity: "test",
        })),
        "reports/comparison": comparison,
        imports: batch,
        "scenarios/preview": {
          ...sample,
          items: [...items, { id: "preview", amount: 355000 }],
          free: -2539750,
        },
      }[path] || {};
    return r.fulfill({ json });
  });
  await page.addInitScript(
    ([s, theme]) => {
      localStorage.setItem("catyq-style", s);
      localStorage.setItem(
        "catyq-theme",
        theme || (s === "classic" ? "dark" : "light"),
      );
    },
    [style, theme],
  );

  return scenario;
}
