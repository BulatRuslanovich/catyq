import { installBudget } from "./browser/budget.mjs";
import {
  checkControls,
  checkWidths,
  checkHomeInteractions,
} from "./browser/interactions.mjs";

export default async function checkLayout(root) {
  // An optional URL fragment selects the interaction pass for a style and theme.
  const variant = root
    .url()
    .split("#")[1]
    ?.match(/^(classic|manga)-(light|dark)$/);
  const interactive = !!variant;
  const issues = [],
    counts = [],
    modes = interactive
      ? [
          [1536, 920, variant[1], variant[2]],
          [360, 800, variant[1], variant[2]],
        ]
      : [
          [360, 800, "classic"],
          [1893, 942, "classic"],
          [320, 680, "manga"],
          [390, 844, "manga"],
          [1366, 768, "manga"],
        ];
  let cases = 0;
  for (const [width, height, style, theme] of modes) {
    const isMobile = width < 741;
    const ctx = await root.context().browser().newContext({
      isMobile,
      hasTouch: isMobile,
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    page.on("pageerror", (err) => issues.push(err.message));
    try {
      const scenario = await installBudget(page, style, theme);
      let n = 0,
        tested = 0;
      const run = style + "-" + theme + "-" + width;
      const captured = new Set();
      const touch =
        interactive && isMobile ? await ctx.newCDPSession(page) : null;
      const dlg = page.locator("dialog[open]");

      const shot = async (name, modal = true, end = false) => {
        const target = modal ? dlg : page.locator("main");
        await target.waitFor();
        // The preview changes the scroll height, including in screenshot runs.
        if (["bill", "bill-end", "trip", "trip-cost"].includes(name))
          await dlg.locator(".result").waitFor();
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all(Array.from(document.images).map((i) => i.decode()));
        });
        const v = await target.evaluate(async (el, end) => {
          const bad = [];
          if (el.nodeName === "DIALOG") {
            // Let the dialog reveal newly expanded details before positioning it.
            await new Promise(requestAnimationFrame);
            el.scrollTop = end ? el.scrollHeight : 0;
          }
          if (end && el.scrollHeight - el.scrollTop - el.clientHeight > 2)
            bad.push("dialog did not reach the bottom");

          const check = (node) => {
            const b = node.getBoundingClientRect();
            if (
              !b.width ||
              (node.closest("details:not([open])") &&
                !node.matches("summary,details"))
            )
              return;
            if (
              node.scrollWidth > node.clientWidth + 3 &&
              !node.matches("input:not([type=date]):not([type=month]),select")
            )
              bad.push(
                node.tagName +
                  "." +
                  node.className +
                  " overflow " +
                  (node.scrollWidth - node.clientWidth),
              );
            if (b.left < -2 || b.right > innerWidth + 2)
              bad.push(node.tagName + " outside");
            if (
              node.matches("input[type=date],input[type=month]") &&
              b.width < 147
            )
              bad.push(node.type + " " + Math.round(b.width));
          };

          check(el);
          for (const node of el.querySelectorAll(
            "input,select,.primary,.pair,.line,.row,.switch,header,summary,.report,.gallery,form,.amount,.steps,.metrics,.statement, .notice",
          ))
            check(node);
          if (el.nodeName === "DIALOG" && innerHeight >= 520) {
            const d = el.getBoundingClientRect(),
              footer = el.querySelector("footer")?.getBoundingClientRect();
            if (
              el.querySelector("header").getBoundingClientRect().top <
              d.top - 1
            )
              bad.push("header");
            if (footer && footer.bottom > d.bottom + 1) bad.push("action");
            const last = Array.from(el.querySelectorAll("input,select,summary"))
              .filter(
                (i) =>
                  i.offsetWidth &&
                  (i.matches("summary") || !i.closest("details:not([open])")),
              )
              .pop();
            if (
              footer &&
              last &&
              el.scrollHeight - el.scrollTop - el.clientHeight < 2 &&
              last.getBoundingClientRect().bottom > footer.top + 2
            )
              bad.push(
                "bottom overlap " +
                  last.tagName +
                  " " +
                  last.outerHTML.slice(0, 70),
              );
          }
          if (document.documentElement.scrollWidth > innerWidth)
            bad.push("document");
          return [...new Set(bad)];
        }, end);
        if (v.length) issues.push([width, name, ...v]);
        if (interactive) {
          n++;
          if (!isMobile) await page.mouse.move(0, 0);
          tested += await checkControls(
            page,
            modal ? dlg : page.locator("body"),
            name,
            run,
            captured,
            touch,
            issues,
          );
          return;
        }
        const file =
          "output/playwright/dialogs/" +
          style +
          width +
          "-" +
          String(++n).padStart(2, "0") +
          "-" +
          name +
          ".png";
        await page.mouse.move(0, 0);
        const box = modal ? await dlg.boundingBox() : null;
        const clip = box
          ? {
              x: Math.max(0, box.x),
              y: Math.max(0, box.y),
              width: Math.min(width, box.width),
              height: Math.min(height, box.height),
            }
          : undefined;
        await page.screenshot({
          path: file,
          clip,
          animations: "disabled",
          scale: "css",
        });
      };

      const click = async (l) => {
        if (!isMobile) return l.first().click();
        await l.first().tap();
        if (interactive && (await page.locator("[data-touching]").count()))
          issues.push([run, n, "stuck after tap"]);
      };

      const text = (s) => page.getByText(s, { exact: true });

      const open = async (l, id) => {
        await click(l);
        await shot(id);
      };

      const close = async () => {
        await click(dlg.locator("header button"));
        await dlg.waitFor({ state: "hidden" });
      };

      const view = async (l, id) => {
        await open(l, id);
        await close();
      };

      const go = async (i, name) => {
        await click(page.locator("nav button").nth(i));
        await shot(name, false);
      };

      await page.goto("/");
      await text("Войти").waitFor();
      await shot("login", false);
      scenario.state = "setup";
      await page.reload();
      await text("Сколько денег сейчас?").waitFor();
      await shot("quick-start", false);
      await click(text("Подробная настройка"));
      await text("Остатки на дату сверки").waitFor();
      await shot("setup", false);
      await click(text("2. Бюджет"));
      await shot("start-plan", false);
      scenario.state = "main";
      await page.reload();
      await page.locator(".home").waitFor();
      await shot("home", false);
      if (
        (await page.locator(".figures em").textContent()).replace(/\s/g, "") !==
        "0₽"
      )
        issues.push([width, "wrong daily amount"]);
      if (!(await page.locator(".shortfall").isVisible()))
        issues.push([width, "missing shortfall"]);
      if (
        await page
          .locator(".monthly details[open], .forecast-panel[open]")
          .count()
      )
        issues.push([width, "monthly details expanded"]);
      for (const section of ["expenses", "accounts", "savings"]) {
        await click(page.locator("." + section + " summary"));
      }
      if (interactive) await shot("expanded", false);
      await page.evaluate(() => window.scrollTo(0, 0));
      if (interactive && !isMobile) {
        await page.locator("nav button").first().focus();
        await page.keyboard.press("Tab");
        if (
          !(await page
            .locator("nav button")
            .nth(1)
            .evaluate((n) => n.matches(":focus-visible")))
        )
          issues.push([run, "navigation focus"]);
      }
      if (width === 1893) {
        for (const toggle of await page.locator(".summary-list summary").all())
          await toggle.click();
        await checkHomeInteractions(page, issues);
        await page.locator(".accounts summary").click();
      }
      await click(page.getByTitle("Приватность", { exact: true }));
      await view(page.locator(".square.add"), "privacy");
      await click(page.getByTitle("Приватность", { exact: true }));
      await view(page.locator(".figures"), "explanation");
      await view(page.locator(".bankstrip button:last-child"), "alerts");
      if (await page.locator(".picture").isVisible()) {
        await view(page.locator(".picture"), "gallery");
      } else {
        await click(page.locator("nav button").nth(4));
        await click(text("Внешний вид"));
        await view(text("Галерея реакций"), "gallery");
        await click(page.locator("nav button").first());
      }
      if (!(await page.locator(".accounts .outline").isVisible()))
        await click(page.locator(".accounts summary"));
      await view(page.locator(".accounts .outline"), "accounts");
      await view(page.locator(".accounts .line").first(), "account");
      await view(page.locator(".monthly h2 button"), "review");
      await open(page.locator(".square.add"), "expense");
      if (
        (await dlg.locator("details[open]").count()) ||
        !(await dlg.getByText("Добавить расход").isVisible())
      )
        issues.push([width, "quick expense"]);
      await click(dlg.getByText("Другая", { exact: true }));
      await dlg.getByLabel("Название категории").fill("Книги");
      await click(dlg.getByText("Топливо", { exact: true }));
      await click(dlg.locator(".purchase-options summary"));
      if (
        (await dlg.getByLabel("Дата", { exact: true }).inputValue()) !==
        scenario.today
      )
        issues.push([width, "expense date"]);
      if (
        (await dlg.locator(".purchase-options .pair select").inputValue()) !==
        "t"
      )
        issues.push([width, "expense account"]);
      await click(dlg.locator(".purchase-options summary"));
      if (isMobile) {
        await page.setViewportSize({ width, height: 410 });
        await dlg.getByLabel("Сумма ₽", { exact: true }).focus();
        await shot("short-window");
        await page.setViewportSize({ width, height });
      }
      for (const [kind, id] of [
        ["Доход", "income"],
        ["Перевод", "transfer"],
        ["Возврат", "refund"],
        ["Расход", "expense-again"],
      ]) {
        await click(dlg.getByText(kind, { exact: true }));
        if (kind !== "Расход") await shot(id);
      }
      await click(text("Чек и накопления"));
      await click(text("Разделить чек"));
      await shot("split", true, true);
      await close();
      await open(
        page.locator(isMobile ? ".mobile .pair > button" : ".import"),
        "import",
      );
      await click(text("Настройки CSV и XLSX"));
      await shot("mapping", true, true);
      await dlg.locator("input[type=file]").setInputFiles({
        name: "demo.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("demo"),
      });
      if (await dlg.getByText("Настройки CSV и XLSX").isVisible())
        issues.push([width, "PDF mapping visible"]);
      await click(dlg.getByText("Проверить", { exact: true }));
      await text("Строки документа").waitFor();
      if (await dlg.evaluate((el) => el.scrollTop > 1))
        issues.push([width, "preview scroll"]);
      await click(text("Оставить ранее загруженные · 2"));
      const previous = dlg
        .locator("details")
        .filter({ hasText: "Совпадения из прошлых загрузок" });
      await click(previous.locator("summary"));
      if (
        (
          await previous
            .locator("select")
            .evaluateAll((els) => els.map((el) => el.value))
        ).join(",") !== "skip,skip" ||
        (await dlg.locator("select:visible").first().inputValue()) !== ""
      )
        issues.push([width, "monthly decisions"]);
      await click(previous.locator("summary"));
      await click(text("Строки документа"));
      await shot("preview");
      await close();
      await go(1, "operations");
      await open(page.locator(".record"), "edit");
      await click(text("Сведения и удаление"));
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => resolve())),
      );
      if (
        await dlg.evaluate(
          (el) =>
            el.querySelector("details[open] .line").getBoundingClientRect()
              .bottom > el.querySelector("footer").getBoundingClientRect().top,
        )
      )
        issues.push([width, "delete action obscured"]);
      await shot("edit-end", true, true);
      await close();
      if (await page.locator(".entry input").count())
        issues.push([width, "checkboxes before selection"]);
      await click(page.getByTitle("Фильтры", { exact: true }));
      await page.getByLabel("Фильтр по счёту").waitFor();
      if (interactive) await shot("filters", false);
      await click(page.getByTitle("Фильтры", { exact: true }));
      await click(text("Выбрать"));
      await click(page.locator(".entry input"));
      await view(text("Изменить категорию · 1"), "category");
      await go(2, "plan");
      if (interactive) {
        const date = page
          .locator(isMobile ? ".week button" : ".calendar button")
          .first();
        const label = await date.textContent();
        await click(date);
        if (
          (await date.getAttribute("aria-pressed")) !== "true" ||
          (await date.textContent()) !== label
        )
          issues.push([run, "calendar selection"]);
        await shot("selected-day", false);
        await click(date);
      }
      await open(page.locator(".agenda .row"), "bill");
      await shot("bill-end", true, true);
      await close();
      await open(text("Запланировать поездку"), "trip");
      // Wait for this calculation, not the result of the previous form state.
      const calculated = page.waitForResponse(
        (response) =>
          response.url().includes("/scenarios/preview") &&
          !!response.request().postDataJSON().data.trip,
      );
      await click(text("Рассчитать поездку"));
      await calculated;
      await shot("trip-cost");
      await close();
      await open(text("Маршрут на несколько дней"), "route");
      await shot("route-end", true, true);
      await close();
      await view(text("Изменить бюджет"), "budget");
      await open(text("Прогноз по дням"), "forecast");
      await click(dlg.locator("summary"));
      await shot("day");
      await close();
      await go(3, "goals");
      await view(text("Добавить цель"), "goal");
      await view(
        page.locator("main .row").filter({ hasText: "Подушка" }),
        "goal-edit",
      );
      await view(text("Прогноз на год"), "projection");
      await open(
        page.locator("main .line").filter({ hasText: "Автокредит" }),
        "loan",
      );
      await click(text("Точный график взносов"));
      await click(text("Добавить взнос"));
      await shot("schedule", true, true);
      await close();
      await go(4, "settings");
      await click(text("Внешний вид"));
      if (interactive) await shot("appearance", false);
      await open(
        page.locator("main .row").filter({ hasText: "Отчёты" }),
        "reports",
      );
      await dlg.locator(".report").waitFor();
      await shot("report-end", true, true);
      await close();
      await open(
        page.locator("main .row").filter({ hasText: "Шаблон месяца" }),
        "template",
      );
      await click(text("Настроить повторения"));
      await open(dlg.locator(".line").first(), "recurrence");
      await close();
      await open(
        page.locator("main .row").filter({ hasText: "Правила" }),
        "rules",
      );
      await open(dlg.locator(".line").first(), "rule-edit");
      await close();
      await open(text("Категории и уведомления"), "preferences");
      await click(dlg.locator("summary"));
      await shot("warnings");
      await close();
      await view(text("Журнал изменений"), "journal");
      await view(text("История импорта"), "history");
      counts.push(interactive ? [run, n, tested, captured.size] : [width, n]);
      if (width === 1893) cases = await checkWidths(page, issues);
    } catch (e) {
      issues.push([width, String(e).slice(0, 350)]);
    } finally {
      await ctx.close();
    }
  }
  if (issues.length) throw Error(JSON.stringify(issues.slice(0, 12)));
  return { counts, cases, issues };
}
