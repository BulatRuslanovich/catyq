import { readFileSync } from "node:fs";
const comparison = JSON.parse(readFileSync(new URL("../fixtures/api/comparison.json",import.meta.url)));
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
  async function checkWidths(page) {
    const widths = [
      320, 360, 375, 390, 412, 540, 740, 741, 768, 900, 960, 966, 1024, 1100, 1120,
      1280, 1366, 1440, 1536, 1893, 1920, 2560,
    ];
    for (const style of ["classic", "manga"]) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page
        .locator("aside .appearance button")
        .nth(style === "classic" ? 0 : 1)
        .click();
      for (let tab = 0; tab < 5; tab++) {
        await page.locator("nav button").nth(tab).click();
        await page
          .locator([".home", ".record", ".week", ".chart", ".slim"][tab])
          .first()
          .waitFor({ state: "attached", timeout: 2500 });
        for (const width of widths) {
          await page.setViewportSize({
            width,
            height: width < 600 ? 800 : width <= 1366 ? 768 : 942,
          });
          const errors = await page.evaluate(() => {
            const errors = [];
            const main = document.querySelector(".layout main");
            if (document.documentElement.scrollWidth > innerWidth)
              errors.push("page");
            for (const el of document.querySelectorAll(
              "main,main header,aside,.bankstrip,.grid,.home section,.totals button,.record,.filters,.switch,.metrics,.fund,.hero .figures,.calendar,.spend button,.cover,.record b,.row,.notice,.entry,.month,.line,.primary",
            )) {
              if (el.clientWidth && el.scrollWidth > el.clientWidth + 2)
                errors.push(
                  (el.className || el.nodeName) +
                    ":" +
                    (el.scrollWidth - el.clientWidth),
                );
            }
            const lines = (el) =>
              el.offsetHeight / parseFloat(getComputedStyle(el).lineHeight);
            if (
              [
                ...main.querySelectorAll(
                  ".metrics em, .figures em, .totals em, .fund em, .spend b, .fund b, .record b",
                ),
              ].some((el) => lines(el) > 1.5)
            )
              errors.push("wrapped amount");
            const grid = main.querySelector(".home");
            if (grid) {
              const cols =
                getComputedStyle(grid).gridTemplateColumns.split(" ").length;
              if (
                (innerWidth >= 1440 && cols !== 2) ||
                (innerWidth < 741 && cols !== 1)
              )
                errors.push("columns:" + cols);
              const box = (s) => grid.querySelector(s).getBoundingClientRect();
              if (
                innerWidth >= 1440 &&
                new Set(
                  [".accounts", ".savings", ".expenses"].map((s) => box(s).top),
                ).size !== 1
              )
                errors.push("alignment");
              if (innerWidth >= 360 && box(".picture").width === 0)
                errors.push("mascot");
              if (innerWidth === 1893 && box(".savings").bottom > innerHeight)
                errors.push("summary below fold");
              if (
                innerWidth === 360 &&
                box(".upcoming .row").bottom >
                  document.querySelector("nav").getBoundingClientRect().top
              )
                errors.push("first payment below fold");
              if (grid.querySelector(".monthly details[open], .forecast-panel[open]"))
                errors.push("unexpected expanded section");
              if (box(".figures em").right > box(".figures").right + 1)
                errors.push("amount");
            }
            return errors;
          });
          if (errors.length) issues.push({ style, tab, width, errors });
        }
      }
    }

    return widths.length * 10;
  }
  async function checkHomeInteractions(page) {
    const theme = page.getByTitle("Тема", { exact: true });
    for (const mode of ["dark", "light"]) {
      await page.locator("." + mode + " .home").waitFor();
      for (const [summary, selector] of [
        [".spend", ".expenses .row"],
        [".fund", ".savings .line"],
      ]) {
        const row = page.locator(selector).first();
        const card = page.locator(summary);
        const toggle = page.locator(selector.split(" ")[0] + " summary");
        await toggle.click();
        await row.scrollIntoViewIfNeeded();
        const bounds = await card.boundingBox();
        const fill = (el) => getComputedStyle(el).backgroundColor;
        await row.hover();
        const highlight = await row.evaluate(
          (el) => getComputedStyle(el, "::after").backgroundColor,
        );
        if (
          highlight === "rgba(0, 0, 0, 0)" ||
          (await card.evaluate(fill)) === highlight
        )
          issues.push([mode, selector, "hover merges with summary"]);
        await page.mouse.move(0, 0);
        await (
          summary === ".spend" ? card.locator("button").last() : card
        ).focus();
        await page.keyboard.press("Tab");
        const top = await row.evaluate((el) => {
          if (!el.matches(":focus-visible")) return null;
          const css = getComputedStyle(el);
          return (
            el.getBoundingClientRect().top -
            parseFloat(css.outlineWidth) -
            parseFloat(css.outlineOffset)
          );
        });
        if (top == null || top <= bounds.y + bounds.height)
          issues.push([mode, selector, "focus overlaps summary"]);
        await toggle.click();
      }
      await theme.click();
    }
  }
  // Probe one instance of each control type in every view. Cancel release
  // before the app can submit forms, navigate, or open a native picker.
  async function checkControls(page, scope, view, run, captured, touch) {
    const selector =
      "button:enabled, a[href], summary, input:enabled, select:enabled";
    const controls = scope.locator(selector);
    const candidates = await controls.evaluateAll((nodes) => {
      const found = new Map();
      for (const [index, el] of nodes.entries()) {
        if (
          !el.getClientRects().length ||
          !el.offsetWidth ||
          (el.closest("details:not([open])") && !el.matches("summary"))
        )
          continue;
        const group = el.closest(
          "nav, .tools, .appearance, .report, .switch, .chips, .steps, .month, .bankstrip, .totals, .spend, .entry, .week, .calendar, .installment, .toggle, .file-picker, dialog header, footer, h2, aside, .pair",
        );
        const label = [
          group?.classList[0] || group?.localName,
          el.classList[0] || el.localName,
          el.ariaLabel === "Уведомления" ? "bell" : "",
          el.type,
          el.matches("[aria-current],[aria-pressed=true]") ? "selected" : "",
          el.closest("details[open]") ? "open" : "",
          el.title,
        ]
          .filter(Boolean)
          .join("-");
        if (!found.has(label)) found.set(label, index);
      }
      return [...found];
    });
    const pos = await scope.evaluate((el) => [window.scrollY, el.scrollTop]);
    await page.evaluate(() => {
      window.blockProbe = (e) => {
        e.preventDefault();
        e.stopImmediatePropagation();
      };
      for (const type of ["click", "mousedown"])
        window.addEventListener(type, window.blockProbe, true);
    });
    try {
      for (const [label, i] of candidates) {
        const el = controls.nth(i);
        const point = await el.evaluate((node) => {
          function pointOf() {
            const b = node.getBoundingClientRect();
            const dialog = node.closest("dialog");
            if (dialog && !node.closest("header,footer")) {
              const top = dialog
                .querySelector("header")
                .getBoundingClientRect().bottom;
              const bottom =
                dialog.querySelector("footer")?.getBoundingClientRect().top ??
                dialog.getBoundingClientRect().bottom;
              if (b.top < top || b.bottom > bottom) return;
            }
            const x = Math.floor(b.x + b.width / 2),
              y = Math.floor(b.y + b.height / 2);
            if (node.contains(document.elementFromPoint(x, y))) return { x, y };
          }
          if (!pointOf())
            node.scrollIntoView({ block: "center", behavior: "instant" });
          return pointOf();
        });
        if (!point) {
          issues.push([run, view, label, "covered"]);
          continue;
        }
        const read = () =>
          el.evaluate((node) => {
            const el =
              node.closest(".file-picker")?.querySelector("span") || node;
            const b = el.getBoundingClientRect();
            const appearance = [
              el,
              ...el.querySelectorAll("span,svg,b,strong,em,i,img"),
            ].map((e) => {
              const c = getComputedStyle(e);
              return [
                c.backgroundColor,
                c.color,
                c.borderColor,
                c.boxShadow,
                c.outline,
                c.filter,
                c.opacity,
                c.textDecorationLine,
                c.transform,
              ];
            });
            for (const pseudo of ["::before", "::after"]) {
              const style = getComputedStyle(el, pseudo);
              if (style.content !== "none")
                appearance.push([style.backgroundColor]);
            }
            return {
              appearance: JSON.stringify(appearance),
              box: JSON.stringify([b.x, b.y, b.width, b.height]),
              hover: node.matches(":hover"),
              pressed:
                node.matches(":active") || !!node.closest("[data-touching]"),
              selected: node.matches("[aria-current],[aria-pressed=true]"),
            };
          });
        if (touch)
          await page.evaluate(
            () => new Promise((done) => requestAnimationFrame(() => done())),
          );
        const before = await read();
        if (!touch) await page.mouse.move(point.x, point.y);
        const hover = touch ? before : await read();
        const snap =
          !captured.has(label) ||
          (label === "row-button" &&
            ["goals", "settings", "plan"].includes(view));
        const picture = async (state) => {
          if (label === "line-button-open" && view === "edit-end") {
            await page.screenshot({
              path:
                "output/playwright/states/" +
                run +
                "/edit-context-" +
                state +
                ".png",
            });
          }
          const b = await el.boundingBox();
          const x = Math.max(0, b.x - 6),
            y = Math.max(0, b.y - 6);
          const size = page.viewportSize();
          await page.screenshot({
            clip: {
              x,
              y,
              width: Math.min(size.width - x, b.width + 12),
              height: Math.min(size.height - y, b.height + 12),
            },
            path:
              "output/playwright/states/" +
              run +
              "/" +
              view +
              "-" +
              label +
              "-" +
              state +
              ".png",
          });
        };
        if (snap && !touch) await picture("hover");
        if (touch)
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [point],
          });
        else await page.mouse.down();
        const pressed = await read();
        if (snap) await picture("press");
        if (touch) {
          // CDP can acknowledge the command before the page handles pointercancel.
          await page.evaluate(() => {
            window.probeCancelled = false;
            window.addEventListener(
              "pointercancel",
              () => {
                window.probeCancelled = true;
              },
              { capture: true, once: true },
            );
          });
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchCancel",
            touchPoints: [],
          });
          await page.waitForFunction(() => window.probeCancelled, null, {
            timeout: 1000,
          });
          if (await page.locator("[data-touching]").count())
            issues.push([run, view, label, "stuck after cancel"]);
        } else {
          await page.mouse.up();
          await page.mouse.move(0, 0);
        }
        captured.add(label);
        if ((!touch && !hover.hover) || !pressed.pressed)
          issues.push([run, view, label, "miss"]);
        if (!touch && !hover.selected && before.appearance === hover.appearance)
          issues.push([run, view, label, "no hover"]);
        if (hover.appearance === pressed.appearance)
          issues.push([
            run,
            view,
            label,
            "no press",
            before.pressed,
            pressed.pressed,
          ]);
        if (hover.box !== before.box || pressed.box !== before.box)
          issues.push([run, view, label, "moved"]);
      }
    } finally {
      if (!touch) await page.mouse.up();
      await scope.evaluate((el, [y, top]) => {
        for (const type of ["click", "mousedown"])
          window.removeEventListener(type, window.blockProbe, true);
        window.scrollTo(0, y);
        el.scrollTop = top;
      }, pos);
    }
    return candidates.length;
  }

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
      const items = [
        "Автокредит",
        "Коммунальные услуги",
        "Интернет и связь",
      ].map((name, i) => ({
        name,
        id: ["loan", "home", "net"][i],
        left: [3000000, 500000, 60000][i],
        kind: "expense",
      }));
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
        day_budget: {days:16,end:"2027-01-03",after_reserve:1723456,pending:3020506,available:-1297050,expected:0,balance:-1297050,opening:-1297050,guide:0,limit:0,spent:0,remaining:0,over:0,usage:0,without_income:0,tomorrow:0,projected:6702950,transfer:0,risk:{date:"2026-12-20",amount:1297050},events:[],late:[]},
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
        goals: [
          { name: "Подушка", amount: 20000000, balance: 9600000, id: "g" },
        ],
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
      sample.day_budget.events = items.map(({id,name,date,left})=>({id,name,date,amount:-left}));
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
      let state = "login";
      await page.route("**/api/v1/**", (r) => {
        const path = r.request().url().split("/api/v1/")[1].split("?")[0];
        if (path === "dashboard" && state === "login")
          return r.fulfill({ status: 401, json: { message: "Вход" } });
        const json =
          {
            dashboard: { ...sample, setup: state === "setup" },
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
        if (interactive && ["bill", "trip", "trip-cost"].includes(name))
          await dlg.locator(".result").waitFor();
        if (modal)
          await dlg.evaluate((d, end) => {
            d.scrollTop = end ? d.scrollHeight : 0;
          }, end);
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all(Array.from(document.images).map((i) => i.decode()));
        });
        const v = await target.evaluate((el) => {
          const bad = [];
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
        });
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
      state = "setup";
      await page.reload();
      await text("Сколько денег сейчас?").waitFor();
      await shot("quick-start", false);
      await click(text("Подробная настройка"));
      await text("Остатки на дату сверки").waitFor();
      await shot("setup", false);
      await click(text("2. Бюджет"));
      await shot("start-plan", false);
      state = "main";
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
      if (await page.locator(".monthly details[open], .forecast-panel[open]").count())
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
        await checkHomeInteractions(page);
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
        sample.today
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
      if (width === 1893) cases = await checkWidths(page);
    } catch (e) {
      issues.push([width, String(e).slice(0, 350)]);
    } finally {
      await ctx.close();
    }
  }
  if (issues.length) throw Error(JSON.stringify(issues.slice(0, 12)));
  return { counts, cases, issues };
}
