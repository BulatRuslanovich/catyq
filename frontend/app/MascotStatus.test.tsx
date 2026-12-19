import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { MascotStatus } from "./Today";
import { report } from "./schema";
import { rub } from "./money";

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
