// Vitest configuration for unit tests (the scheduling engine, sample data, safety guard).
// They need no database: database tests (*.db.test.ts) run separately with
// `npm run test:db` (vitest.db.config.mts).
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Tests live next to the code they test, e.g. src/lib/scheduling/time.test.ts.
    include: ["src/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "src/**/*.db.test.ts"],
    // The engine is pure TypeScript, so a plain Node environment is enough (no browser DOM).
    environment: "node",
    // Step 1 has no tests yet; without this, `vitest run` exits with an error.
    passWithNoTests: true,
  },
});
