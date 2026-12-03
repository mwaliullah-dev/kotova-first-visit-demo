// Playwright configuration for the E2E (browser) and API tests in e2e/.
// Unit tests are separate: Vitest only runs src/**/*.test.ts.
import { defineConfig, devices } from "@playwright/test";
import { loadDatabaseEnv } from "./src/db/env";
import { checkDatabaseEnv } from "./src/db/safety";

// Database safety, before Playwright starts the server: the tests need
// DATABASE_TARGET=test (set by `npm run test:e2e`) and both URLs must point to the local
// test database (.env.test.local, or CI's env). Otherwise this throws and nothing runs.
loadDatabaseEnv();
const { url: directUrl } = checkDatabaseEnv(process.env, "test");
// checkDatabaseEnv("test") has just required both URLs to be set and safe.
const pooledUrl = process.env.DATABASE_URL;
if (!pooledUrl) throw new Error("DATABASE_URL is not set.");

// Not 3000, so a running `npm run dev` is never mistaken for the server under test.
const PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  // All tests share one test database, so they must not run at the same time:
  // one test's booking would change what another test sees.
  fullyParallel: false,
  workers: 1,
  // In CI, fail if a `test.only` was committed by mistake.
  forbidOnly: !!process.env.CI,
  // No retries: a test that only passes on a second try hides a real problem.
  retries: 0,
  // "list" prints progress in the terminal; "html" writes playwright-report/ for debugging.
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    // Explicit local address of the server started below.
    baseURL: `http://localhost:${PORT}`,
    // Keep a trace (DOM snapshots, network, console) only for failed tests.
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Test the production build, like the deployed app. Run `npm run build` first.
  webServer: {
    command: `npm start -- -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    // Always start a fresh server, never reuse one that may use another database.
    reuseExistingServer: false,
    timeout: 60_000,
    // Passed explicitly. `next start` would otherwise read .env.local (development);
    // values given here win over its .env files, and the server's own guard
    // (src/db/index.ts) checks them again before connecting.
    env: {
      DATABASE_TARGET: "test",
      DATABASE_URL: pooledUrl,
      DATABASE_URL_UNPOOLED: directUrl,
    },
  },
});
