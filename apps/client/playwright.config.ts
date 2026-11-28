import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:4173",
    viewport: { width: 1280, height: 720 },
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 720 }, launchOptions: { args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] } } }],
  webServer: [
    {
      command: "pnpm exec vite preview --port 4173 --strictPort",
      url: "http://localhost:4173",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      // Servidor de juego para las pruebas en línea (bot de respaldo rápido).
      command: "pnpm --filter @gol/server exec tsx src/index.ts",
      url: "http://localhost:2567/health",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: { PORT: "2567", BOT_AFTER_MS: "1500", SUPABASE_URL: "", DATABASE_URL: "", ENABLE_TEST_API: "1", RATE_LIMIT: "0" },
    },
  ],
});
