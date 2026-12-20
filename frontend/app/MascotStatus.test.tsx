import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { MascotStatus } from "./MascotStatus";
import { rub } from "./money";
import { report } from "./schema";

const fixture = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL("../../fixtures/api/" + name + ".json", import.meta.url),
      "utf8",
    ),
  );

const hint = fixture("category-hint");
const budget = report.parse({
  ...fixture("after"),
  stale: false,
  category_hint: hint,
});

function render(d = budget, hidden = false) {
  return renderToStaticMarkup(
    <MascotStatus
      d={d}
      hidden={hidden}
      status="Всё по плану"
      controls={{
        cash: (n) => rub(n!),
        fmt: (date) =>
          new Date(date + "T12:00").toLocaleDateString("ru", {
            month: "long",
            day: "numeric",
          }),
      }}
    />,
  ).replace(/\s/g, " ");
}

test("a mascot status explains spending over matching days", () => {
  const view = render();
  expect(view).toContain("Всё по плану");
  expect(view).toContain("«Продукты» — на 18% больше обычного");
  expect(view).toContain("1–19 декабря · 11 800 ₽");
  expect(view).toContain("Среднее за те же дни (3 мес.) — 10 000 ₽");
  expect(
    render({ ...budget, category_hint: { ...hint, percent: -25, days: 1 } }),
  ).toContain("на 25% меньше обычного");
});

test("a payday estimate shows free money, zero or a shortfall without hiding the category", () => {
  const payday_hint = fixture("payday-hint");
  const d = report.parse({
    ...fixture("payday"),
    payday_hint,
    category_hint: hint,
  });
  expect(render(d)).toContain("При таком темпе к зарплате останется 3 420 ₽");
  expect(render(d)).toContain("В среднем за 7 дней — 1 000 ₽ в день");
  expect(render(d)).toContain("«Продукты»");
  expect(
    render({ ...d, payday_hint: { ...payday_hint, remaining: 0 } }),
  ).toContain("свободных денег не останется");
  expect(
    render({ ...d, payday_hint: { ...payday_hint, remaining: -12300 } }),
  ).toContain("не хватит 123 ₽");
  expect(render(d, true)).toBe("");
  expect(render({ ...d, stale: true })).toBe("");
  expect(
    report.safeParse({ ...d, payday_hint: { ...payday_hint, average: 0 } })
      .success,
  ).toBe(false);
  expect(render(budget)).not.toContain("При таком темпе");
});

test("a low card balance shows the transfer ceiling without exposing private data", () => {
  const card_hint = fixture("card-hint");
  const d = report.parse({ ...fixture("payday"), card_hint });
  const accounts = [
    { id: "a", name: "Карта", kind: "card" },
    { id: "b", name: "Вклад", kind: "saving" },
    { id: "c", name: "Кошелёк", kind: "cash" },
  ];
  const book = { ...d.book, accounts };
  const view = render({ ...d, book });
  expect(view).toContain(
    "На карте 350 ₽. С накопительного можно перевести до 12 000 ₽, сохранив резерв.",
  );
  expect(
    render({
      ...d,
      card_hint: { ...card_hint, card: 0 },
      book: {
        ...book,
        accounts: [
          ...accounts,
          ...accounts.slice(0, 2).map((a) => ({ ...a, id: a.id + "2" })),
        ],
      },
    }),
  ).toContain("На картах 0 ₽. С накопительных счетов");
  expect(render(d, true)).toBe("");
  expect(render({ ...d, stale: true })).toBe("");
  expect(render({ ...d, card_hint: undefined })).not.toContain(
    "можно перевести",
  );
  expect(
    report.safeParse({ ...d, card_hint: { ...card_hint, available: 0 } })
      .success,
  ).toBe(false);
});

test("loan progress displays the remaining goal balance and a capped progress bar", () => {
  const loan_hint = fixture("loan-hint");
  const d = report.parse({ ...fixture("after"), loan_hint });
  const view = render(d);
  expect(view).toContain("На досрочный взнос собрано 75%");
  expect(view).toContain("75 000 ₽ из 100 000 ₽ · Осталось 25 000 ₽");
  expect(view).toMatch(/<progress[^>]*value="75"/);
  const completed = render({
    ...d,
    loan_hint: { ...loan_hint, saved: 11000000, percent: 100 },
  });
  expect(completed).toContain("100% — цель достигнута");
  expect(completed).toContain("Накоплено 110 000 ₽ при цели 100 000 ₽");
  expect(completed).not.toContain("Осталось");
  expect(
    render({ ...d, loan_hint: { ...loan_hint, saved: 0, percent: 0 } }),
  ).toContain("собрано 0%");
  expect(render(d, true)).toBe("");
  expect(render({ ...d, stale: true })).toBe("");
  expect(render(budget)).not.toContain("досрочный взнос");
});

test("a loan reserve without a target explains where to set one", () => {
  const loan_hint = { ...fixture("loan-hint"), target: 0, percent: null };
  const d = report.parse({ ...fixture("after"), loan_hint });
  expect(render(d)).toContain("На досрочный взнос отложено 75 000 ₽");
  expect(render(d)).toContain("Укажите сумму взноса в «Цели → На кредит»");
  expect(render(d)).not.toContain("<progress");
  expect(
    report.safeParse({ ...d, loan_hint: { ...loan_hint, percent: 0 } }).success,
  ).toBe(false);
});

test("private, stale and closed budgets reveal no status or spending", () => {
  expect(render(budget, true)).toBe("");
  expect(render({ ...budget, stale: true })).toBe("");
  expect(render({ ...budget, plan: { ...budget.plan, closed: true } })).toBe(
    "",
  );
  expect(render({ ...budget, category_hint: undefined })).toContain(
    "Всё по плану",
  );
  expect(
    report.safeParse({ ...budget, category_hint: { ...hint, average: 0 } })
      .success,
  ).toBe(false);
});
