// Unit tests for the database safety guard and the env file loader.
// No database is needed: the guard only reads strings, and the loader reads a temp folder.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadDatabaseEnv } from "./env";
import { checkDatabaseEnv, DatabaseSafetyError, type DatabaseEnv } from "./safety";

// Fictional URLs. The password is unique so the tests can check it is never printed.
const PASSWORD = "s3cret-pw";
const TEST_URL = `postgres://app:${PASSWORD}@localhost:5432/kotova_test`;
// Shaped like Neon's URLs, including its SSL parameters.
const NEON_SSL = "sslmode=require&channel_binding=require";
const DEV_POOLED = `postgresql://app:${PASSWORD}@ep-dev-pooler.example.neon.tech/kotova_dev?${NEON_SSL}`;
const DEV_DIRECT = `postgresql://app:${PASSWORD}@ep-dev.example.neon.tech/kotova_dev?${NEON_SSL}`;
const PROD_POOLED = `postgresql://app:${PASSWORD}@ep-prod-pooler.example.neon.tech/kotova_prod?${NEON_SSL}`;
const PROD_DIRECT = `postgresql://app:${PASSWORD}@ep-prod.example.neon.tech/kotova_prod?${NEON_SSL}`;

const testEnv = (): DatabaseEnv => ({
  DATABASE_TARGET: "test",
  DATABASE_URL: TEST_URL,
  DATABASE_URL_UNPOOLED: TEST_URL,
});

// Runs `fn`, expects a DatabaseSafetyError and returns its message.
function failure(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(DatabaseSafetyError);
    const message = (error as Error).message;
    expect(message).not.toContain(PASSWORD); // never print credentials
    expect(message).not.toContain("neon.tech");
    return message;
  }
  throw new Error("expected a DatabaseSafetyError");
}

describe("checkDatabaseEnv: target", () => {
  it("rejects a missing DATABASE_TARGET, even with NODE_ENV set", () => {
    const env = { NODE_ENV: "test", DATABASE_URL: TEST_URL, DATABASE_URL_UNPOOLED: TEST_URL };
    expect(failure(() => checkDatabaseEnv(env, "test"))).toContain("DATABASE_TARGET is not set");
  });

  it("rejects an unknown DATABASE_TARGET", () => {
    const env = { ...testEnv(), DATABASE_TARGET: "staging" };
    expect(failure(() => checkDatabaseEnv(env, "app"))).toContain("development, test or production");
  });

  it("tests require DATABASE_TARGET=test", () => {
    const env = { DATABASE_TARGET: "development", DATABASE_URL: DEV_POOLED, DATABASE_URL_UNPOOLED: DEV_DIRECT };
    expect(failure(() => checkDatabaseEnv(env, "test"))).toContain("require DATABASE_TARGET=test");
  });
});

describe("checkDatabaseEnv: test database", () => {
  it("accepts local test URLs and returns the direct one", () => {
    expect(checkDatabaseEnv(testEnv(), "test")).toEqual({ target: "test", url: TEST_URL });
  });

  it("accepts 127.0.0.1 and postgresql://", () => {
    const url = `postgresql://app:${PASSWORD}@127.0.0.1:5432/kotova_test`;
    const env = { DATABASE_TARGET: "test", DATABASE_URL: url, DATABASE_URL_UNPOOLED: url };
    expect(checkDatabaseEnv(env, "test").url).toBe(url);
  });

  it.each(["DATABASE_URL", "DATABASE_URL_UNPOOLED"])("rejects a missing %s", (name) => {
    const env = { ...testEnv(), [name]: undefined };
    expect(failure(() => checkDatabaseEnv(env, "test"))).toContain(`${name} is not set`);
  });

  it.each(["DATABASE_URL", "DATABASE_URL_UNPOOLED"])("rejects a non-local %s", (name) => {
    const env = { ...testEnv(), [name]: `postgres://app:${PASSWORD}@db.example.neon.tech/kotova_test` };
    expect(failure(() => checkDatabaseEnv(env, "test"))).toContain(`${name} must point to localhost`);
  });

  it("rejects the development or production database for tests", () => {
    for (const url of [DEV_POOLED, PROD_POOLED]) {
      const env = { ...testEnv(), DATABASE_URL: url };
      // Caught by the host rule first: Neon is never localhost.
      expect(failure(() => checkDatabaseEnv(env, "test"))).toContain("DATABASE_URL must point to localhost");
    }
  });

  it("rejects a local database with the wrong name", () => {
    const env = { ...testEnv(), DATABASE_URL_UNPOOLED: `postgres://app:${PASSWORD}@localhost:5432/kotova_dev` };
    expect(failure(() => checkDatabaseEnv(env, "test"))).toContain("DATABASE_URL_UNPOOLED must use");
  });

  it("rejects an invalid URL without printing it", () => {
    const env = { ...testEnv(), DATABASE_URL: `not-a-url-${PASSWORD}` };
    expect(failure(() => checkDatabaseEnv(env, "test"))).toContain("DATABASE_URL is not a valid URL");
  });

  it("rejects a URL that is not PostgreSQL", () => {
    const env = { ...testEnv(), DATABASE_URL: `mysql://app:${PASSWORD}@localhost/kotova_test` };
    expect(failure(() => checkDatabaseEnv(env, "test"))).toContain("postgres://");
  });
});

describe("checkDatabaseEnv: development and production", () => {
  const devEnv = { DATABASE_TARGET: "development", DATABASE_URL: DEV_POOLED, DATABASE_URL_UNPOOLED: DEV_DIRECT };
  const prodEnv = { DATABASE_TARGET: "production", DATABASE_URL: PROD_POOLED, DATABASE_URL_UNPOOLED: PROD_DIRECT };

  it("the app uses the pooled URL, scripts the direct URL", () => {
    expect(checkDatabaseEnv(devEnv, "app").url).toBe(DEV_POOLED);
    expect(checkDatabaseEnv(devEnv, "migrate").url).toBe(DEV_DIRECT);
    expect(checkDatabaseEnv(devEnv, "seed").url).toBe(DEV_DIRECT);
  });

  it("the app only needs the pooled URL (as on Vercel)", () => {
    expect(checkDatabaseEnv({ ...prodEnv, DATABASE_URL_UNPOOLED: undefined }, "app").url).toBe(PROD_POOLED);
  });

  it("a script needs the direct URL", () => {
    const env = { ...devEnv, DATABASE_URL_UNPOOLED: undefined };
    expect(failure(() => checkDatabaseEnv(env, "migrate"))).toContain("DATABASE_URL_UNPOOLED is not set");
  });

  it("rejects the production database when the target is development", () => {
    const env = { ...devEnv, DATABASE_URL_UNPOOLED: PROD_DIRECT };
    expect(failure(() => checkDatabaseEnv(env, "app"))).toContain('must use the database "kotova_dev"');
  });

  it("rejects the development database when the target is production", () => {
    const env = { ...prodEnv, DATABASE_URL: DEV_POOLED };
    expect(failure(() => checkDatabaseEnv(env, "app"))).toContain('must use the database "kotova_prod"');
  });

  it("seeding production needs the explicit flag", () => {
    expect(failure(() => checkDatabaseEnv(prodEnv, "seed"))).toContain("--allow-production");
    expect(checkDatabaseEnv(prodEnv, "seed", { allowProduction: true }).url).toBe(PROD_DIRECT);
  });
});

// Regression tests: parts of a URL that `pg` reads but a simple check would miss.
describe("checkDatabaseEnv: URL tricks that could bypass the checks", () => {
  const LOCAL = `postgres://app:${PASSWORD}@localhost:5432/kotova_test`;
  const check = (url: string) =>
    checkDatabaseEnv({ DATABASE_TARGET: "test", DATABASE_URL: url, DATABASE_URL_UNPOOLED: url }, "test");

  it("accepts Neon's SSL parameters", () => {
    const env = { DATABASE_TARGET: "development", DATABASE_URL: DEV_POOLED };
    expect(checkDatabaseEnv(env, "app").url).toBe(DEV_POOLED);
    expect(check(`${LOCAL}?sslmode=verify-full`).url).toBe(`${LOCAL}?sslmode=verify-full`);
  });

  it("accepts the IPv6 localhost", () => {
    const url = `postgres://app:${PASSWORD}@[::1]:5432/kotova_test`;
    expect(check(url).url).toBe(url);
  });

  // `pg` copies every query parameter into its settings, overriding the URL's parts.
  it.each([
    "host=ep-prod.example.neon.tech",
    "port=6543",
    "user=other",
    `password=${PASSWORD}`,
    "database=kotova_prod",
    "dbname=kotova_prod",
    "options=-c%20search_path%3Dother",
    "sslrootcert=/etc/passwd",
    "application_name=x",
    "ho%73t=ep-prod.example.neon.tech", // "host", %-encoded
  ])("rejects the query parameter %s", (param) => {
    expect(failure(() => check(`${LOCAL}?${param}`))).toContain("query parameter that is not allowed");
  });

  it.each(["disable", "prefer", "no-verify", "allow"])("rejects sslmode=%s", (mode) => {
    expect(failure(() => check(`${LOCAL}?sslmode=${mode}`))).toContain("unsupported sslmode value");
  });

  it("rejects a repeated parameter (pg would use the last one)", () => {
    expect(failure(() => check(`${LOCAL}?sslmode=require&sslmode=disable`))).toContain("repeats the sslmode");
  });

  // Empty parts are filled in by `pg` from PGHOST, PGUSER and PGPASSWORD.
  it.each([
    ["no password", "postgres://app@localhost:5432/kotova_test", "user name and password"],
    ["no user", `postgres://:${PASSWORD}@localhost:5432/kotova_test`, "user name and password"],
    ["an encoded socket path as host", `postgres://app:${PASSWORD}@%2Ftmp/kotova_test`, "plain host name"],
    ["no host", `postgres://app:${PASSWORD}@:5432/kotova_test`, ""],
  ])("rejects a URL with %s", (_case, url, message) => {
    expect(failure(() => check(url))).toContain(message);
  });

  it.each(["/kotova_test/", "/kotova%5Ftest", "/"])("rejects the database path %s", (path) => {
    const url = `postgres://app:${PASSWORD}@localhost:5432${path}`;
    expect(failure(() => check(url))).toContain('must use the database "kotova_test"');
  });

  // Bad %-encoding must give our own error, never a URIError or a message with the URL.
  it.each([
    ["a bad escape in the password", `postgres://app:${PASSWORD}%zz@localhost/kotova_test`, "invalid %-encoding"],
    ["a trailing %", `postgres://app:${PASSWORD}@localhost/kotova_test%`, "invalid %-encoding"],
    ["a space", `postgres://app:${PASSWORD} @localhost/kotova_test`, "whitespace"],
    ["broken UTF-8 in the password", `postgres://app:${PASSWORD}%C3@localhost/kotova_test`, "valid user name and password"],
  ])("rejects %s with a sanitized error", (_case, url, message) => {
    expect(failure(() => check(url))).toContain(message);
  });
});

describe("loadDatabaseEnv", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "kotova-env-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const write = (file: string, text: string) => writeFileSync(join(dir, file), text);

  it("needs DATABASE_TARGET before it reads any file", () => {
    write(".env.local", `DATABASE_URL=${DEV_POOLED}\n`);
    expect(failure(() => loadDatabaseEnv({}, dir))).toContain("DATABASE_TARGET is not set");
  });

  it("tests read only .env.test.local, never the development .env.local", () => {
    write(".env.local", `DATABASE_URL=${DEV_POOLED}\nDATABASE_URL_UNPOOLED=${DEV_DIRECT}\n`);
    write(".env.test.local", `DATABASE_URL=${TEST_URL}\nDATABASE_URL_UNPOOLED=${TEST_URL}\n`);
    const env: DatabaseEnv = { DATABASE_TARGET: "test" };
    expect(loadDatabaseEnv(env, dir)).toBe("test");
    expect(env).toEqual(testEnv());
  });

  it("without .env.test.local, tests get no URLs, so the guard stops them", () => {
    write(".env.local", `DATABASE_URL=${DEV_POOLED}\nDATABASE_URL_UNPOOLED=${DEV_DIRECT}\n`);
    const env: DatabaseEnv = { DATABASE_TARGET: "test" };
    loadDatabaseEnv(env, dir);
    expect(env.DATABASE_URL).toBeUndefined();
    expect(failure(() => checkDatabaseEnv(env, "test"))).toContain("is not set");
  });

  it("values already set (CI) win over the file", () => {
    write(".env.test.local", `DATABASE_URL=postgres://other@localhost/kotova_test\n`);
    const env = testEnv();
    loadDatabaseEnv(env, dir);
    expect(env.DATABASE_URL).toBe(TEST_URL);
  });

  it("copies only the database URLs", () => {
    write(".env.test.local", `DATABASE_URL=${TEST_URL}\nOTHER=1\n`);
    const env: DatabaseEnv = { DATABASE_TARGET: "test" };
    loadDatabaseEnv(env, dir);
    expect(env.OTHER).toBeUndefined();
  });

  it("rejects a file that names another target", () => {
    write(".env.test.local", `DATABASE_TARGET=development\nDATABASE_URL=${TEST_URL}\n`);
    expect(failure(() => loadDatabaseEnv({ DATABASE_TARGET: "test" }, dir))).toContain(".env.test.local");
  });

  it("production reads no file at all", () => {
    write(".env.local", `DATABASE_URL=${DEV_POOLED}\n`);
    const env: DatabaseEnv = { DATABASE_TARGET: "production" };
    loadDatabaseEnv(env, dir);
    expect(env.DATABASE_URL).toBeUndefined();
  });
});
