import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.spec.ts",
  workers: 1,
  timeout: 22000,
  expect: { timeout: 4000 },
  use: {
    baseURL: "http://127.0.0.1:4217",
    viewport: { width: 1280, height: 800 },
  },
});
