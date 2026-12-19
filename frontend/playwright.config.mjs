import { defineConfig } from "@playwright/test";

const port = Number(process.env.CATYQ_LAYOUT_PORT || 8795);
const baseURL = `http://127.0.0.1:${port}/`;
export default defineConfig({
  use: { baseURL },
  testMatch: "layout.e2e.mjs",
  outputDir: "../output/playwright/results",
  timeout: 240_000,
  workers: Number(process.env.CATYQ_LAYOUT_WORKERS || 1),
  fullyParallel: true,
  webServer: {
    command: `python3 -m http.server ${port} --bind 127.0.0.1 --directory out`,
    url: baseURL,
    reuseExistingServer: false,
  },
});
