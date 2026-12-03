// Playwright configuration for the E2E (browser) and API tests in e2e/.
// Unit tests are separate: Vitest only runs src/**/*.test.ts.
import { defineConfig, devices } from "@playwright/test";

// Not 3000, so a running `npm run dev` is never mistaken for the server under test.
const PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  // The app keeps its data in one shared in-memory store, so tests must not run at the
  // same time: one test's booking would change what another test sees.
  fullyParallel: false,
  workers: 1,
  // In CI, fail if a `test.only` was committed by mistake.
  forbidOnly: !!process.env.CI,
  // No retries: a test that only passes on a second try hides a real problem.
  retries: 0,
  // "list" prints progress in the terminal; "html" writes playwright-report/ for debugging.
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Keep a trace (DOM snapshots, network, console) only for failed tests.
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Test the production build, like the deployed app. Run `npm run build` first.
  webServer: {
    command: `npm start -- -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    // Always start a fresh server, so every run begins with the sample data.
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
