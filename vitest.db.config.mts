// Vitest configuration for the database integration tests (`npm run test:db`).
// They run against the local test database (kotova_test) only: src/db/test-setup.ts checks
// DATABASE_TARGET=test and both URLs before any test file is loaded.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // The tests call the real API route handlers, which import with "@/..." (tsconfig paths).
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.db.test.ts"],
    environment: "node",
    setupFiles: ["src/db/test-setup.ts"],
    // One shared database: test files must not run at the same time.
    fileParallelism: false,
  },
});
