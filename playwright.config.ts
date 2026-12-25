import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  testMatch: "*.spec.ts",
  fullyParallel: true,
  timeout: 20_000,
  reporter: "line",
  // The size of a small phone. The page is opened from disk, as it would be without a network.
  use: { viewport: { width: 360, height: 740 }, hasTouch: true, deviceScaleFactor: 2 },
});
