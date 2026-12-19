import { test, expect } from "@playwright/test";
import checkLayout from "../tests/responsive.mjs";

for (const mode of [
  "layout",
  "classic-light",
  "classic-dark",
  "manga-light",
  "manga-dark",
]) {
  test(mode, async ({ page }) => {
    await page.goto("about:blank#" + mode);
    const { cases, counts } = await checkLayout(page);
    if (mode === "layout") expect(cases).toBe(210);
    console.log(mode, counts);
  });
}
