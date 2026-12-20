export async function checkWidths(page, issues) {
  const widths = [
    320, 345, 360, 366, 375, 390, 405, 406, 412, 540, 740, 741, 768, 900, 901,
    960, 966, 1024, 1099, 1100, 1120, 1150, 1229, 1230, 1280, 1366, 1440, 1536,
    1893, 1920, 2560,
  ];
  for (const style of ["classic", "manga"]) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.locator("nav button").last().click();
    if (!(await page.locator(".appearance-panel[open]").count()))
      await page.locator(".appearance-panel summary").click();
    await page
      .locator(".appearance-panel")
      .getByRole("button", {
        name: style === "classic" ? "Классика" : "Манга",
        exact: true,
      })
      .click();
    await page.locator("." + style + " .appearance-panel").waitFor();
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

          const bar = document.querySelector(".topbar");
          if (bar.scrollWidth > bar.clientWidth + 3) errors.push("toolbar");
          for (const el of bar.querySelectorAll(
            ".logo, .month-toggle, nav button",
          )) {
            for (const node of el.childNodes) {
              if (node.nodeType !== Node.TEXT_NODE || !node.textContent.trim())
                continue;
              const range = document.createRange();
              range.selectNodeContents(node);
              if (range.getClientRects().length > 1)
                errors.push("wrapped " + el.textContent);
            }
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
            if (
              grid.querySelector(
                ".monthly details[open], .forecast-panel[open]",
              )
            )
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

export async function checkHomeInteractions(page, issues) {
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
export async function checkControls(
  page,
  scope,
  view,
  run,
  captured,
  touch,
  issues,
) {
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
