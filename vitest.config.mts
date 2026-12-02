// Vitest configuration for unit tests (the scheduling engine and store).
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Tests live next to the code they test, e.g. src/lib/scheduling/time.test.ts.
    include: ["src/**/*.test.ts"],
    // The engine is pure TypeScript, so a plain Node environment is enough (no browser DOM).
    environment: "node",
    // Step 1 has no tests yet; without this, `vitest run` exits with an error.
    passWithNoTests: true,
  },
});
