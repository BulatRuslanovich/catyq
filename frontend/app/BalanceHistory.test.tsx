import { readFileSync } from "node:fs";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { BalanceHistory } from "./BalanceHistory";
import { balanceHistory } from "./schema";
import { rub } from "./money";

const page = balanceHistory.parse(
  JSON.parse(
    readFileSync(
      new URL("../../fixtures/api/balance-history.json", import.meta.url),
      "utf8",
    ),
  ),
);

function render(data: typeof page) {
  const client = new QueryClient();
  client.setQueryData(["balance-history", 4], {
    pages: [data],
    pageParams: [null],
  });
  const html = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <BalanceHistory
        version={4}
        cash={(n) => (n == null ? "Неизвестно" : rub(n))}
      />
    </QueryClientProvider>,
  );
  client.clear();
  return html.replace(/<[^>]*>/g, "").replace(/\s/g, " ");
}

test("history shows the reason, time and both sides of each change", () => {
  const text = render(page);
  expect(text).toContain(
    new Date(page.items[0].created).toLocaleDateString("ru", {
      dateStyle: "long",
    }),
  );
  expect(text).toContain("Отмена последнего действия");
  expect(text).toContain("Резерв60 000 ₽ → 50 000 ₽");
  expect(text).toContain("Карта2 000 ₽ → 5 000 ₽");
  expect(text).toContain("Накопительный80 000 ₽ → 77 000 ₽");
  expect(text).toContain("Неизвестно → 2 000 ₽");
  expect(text).not.toContain("Показать более ранние изменения");
});

test("history offers more entries only with a cursor", () => {
  expect(render({ items: page.items.slice(0, 2), next: 3 })).toContain(
    "Показать более ранние изменения",
  );
  expect(render({ items: [], next: null })).toContain(
    "Остатки и резерв ещё не менялись",
  );
});
