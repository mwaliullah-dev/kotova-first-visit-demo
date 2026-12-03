// Runs before every database test file (vitest.db.config.mts), before the store is used.
// Database tests must say they are tests (DATABASE_TARGET=test, set by `npm run test:db`)
// and use only the local test database from .env.test.local (or CI's env). If anything
// is missing or points elsewhere, the guard throws and no test runs.
import { afterAll } from "vitest";
import { loadDatabaseEnv } from "./env";
import { closeDb } from "./index";
import { checkDatabaseEnv } from "./safety";

loadDatabaseEnv();
checkDatabaseEnv(process.env, "test");

// Close the shared pool after each file, so the test run can exit.
afterAll(closeDb);
