import { defineConfig } from "@playwright/test";

export default defineConfig({
  testMatch: "layout.e2e.mjs",
  outputDir: "../output/playwright/results",
  timeout: 240_000,
  workers: 1,
  webServer: {
    command: "python3 -m http.server 8795 --bind 127.0.0.1 --directory out-v2",
    url: "http://127.0.0.1:8795/",
    reuseExistingServer: false,
  },
});
