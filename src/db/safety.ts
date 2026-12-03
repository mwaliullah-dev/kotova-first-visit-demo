// Database safety guard: decides whether a database URL may be used, before anything
// connects. It keeps tests away from real data and stops a script from writing to the
// wrong database by accident. Pure functions only (no connection, no file reads), so it
// is unit tested without a database.
//
// Errors name the environment variable, never its value: a URL holds a password and
// error messages end up in terminals and CI logs.

// Which database a process is meant to use. Always set explicitly, never guessed from
// NODE_ENV: `next start` runs with NODE_ENV=production even during the E2E tests.
export type DatabaseTarget = "development" | "test" | "production";

const TARGETS: readonly DatabaseTarget[] = ["development", "test", "production"];

// Each environment has its own database name, so a URL for one environment is rejected
// in every other, even if someone copies it into the wrong file.
export const DATABASE_NAMES: Record<DatabaseTarget, string> = {
  development: "kotova_dev",
  test: "kotova_test",
  production: "kotova_prod",
};

// Test databases must run on this machine (Docker locally, a service container in CI),
// so automated tests can never reach a hosted Neon database.
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

// What the caller is about to do:
// - app: the Next.js server's queries (pooled URL)
// - migrate: drizzle-kit migrations (direct URL)
// - seed: load the sample data, which replaces existing rows (direct URL)
// - test: automated tests (both URLs, and the target must be "test")
export type DatabaseUse = "app" | "migrate" | "seed" | "test";

export type DatabaseEnv = Record<string, string | undefined>;

export type SafeDatabaseConfig = {
  target: DatabaseTarget;
  url: string; // the URL the caller should connect with
};

export class DatabaseSafetyError extends Error {
  constructor(message: string) {
    super(`Database safety check failed: ${message}`);
    this.name = "DatabaseSafetyError";
  }
}

// Reads DATABASE_TARGET. There is no default: a missing target is an error.
export function readTarget(env: DatabaseEnv): DatabaseTarget {
  const value = env.DATABASE_TARGET;
  if (!value) throw new DatabaseSafetyError("DATABASE_TARGET is not set (development, test or production).");
  const target = TARGETS.find((t) => t === value);
  if (!target) throw new DatabaseSafetyError("DATABASE_TARGET must be development, test or production.");
  return target;
}

// The only query parameters allowed, with their allowed values: the SSL settings in
// Neon's URLs. `pg` turns every query parameter into a connection setting, so
// ?host=, ?port=, ?user=, ?password= or ?options= would quietly override the parts of
// the URL this guard checked, and ?sslrootcert= would read a local file. Weaker SSL
// modes (disable, prefer, no-verify) are not allowed either.
const ALLOWED_PARAMS = new Map<string, readonly string[]>([
  ["sslmode", ["require", "verify-full"]],
  ["channel_binding", ["require"]],
]);

// A plain host name or IPv4 address. Excludes %-encoding, which `pg` decodes, so
// "%2Fsome%2Fdir" would become a local Unix socket path.
const PLAIN_HOST = /^[a-z0-9.-]+$/i;

// Whitespace, or a "%" not followed by two hex digits. `pg` re-encodes such a URL
// before reading it, so it could see different parts than this guard; reject it instead.
const BAD_ENCODING = /\s|%(?![0-9a-f]{2})/i;

// True if every %-sequence decodes to valid text ("%C3" alone does not).
function decodes(text: string): boolean {
  try {
    decodeURIComponent(text);
    return true;
  } catch {
    return false;
  }
}

// Checks one URL against the target. `name` is the variable name used in messages.
// Messages never include the URL or any part of it (it holds the password).
function checkUrl(name: string, value: string, target: DatabaseTarget): void {
  if (BAD_ENCODING.test(value)) {
    throw new DatabaseSafetyError(`${name} contains whitespace or invalid %-encoding.`);
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    // Our own message: the built-in error would include the URL (and its password).
    throw new DatabaseSafetyError(`${name} is not a valid URL.`);
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new DatabaseSafetyError(`${name} must start with postgres:// or postgresql://.`);
  }

  // An empty host, user or password is filled in by `pg` from PGHOST, PGUSER or
  // PGPASSWORD, which this guard cannot see. So all three must be in the URL.
  if (!PLAIN_HOST.test(url.hostname) && url.hostname !== "[::1]") {
    throw new DatabaseSafetyError(`${name} must have a plain host name.`);
  }
  if (!url.username || !url.password || !decodes(url.username) || !decodes(url.password)) {
    throw new DatabaseSafetyError(`${name} must include a valid user name and password.`);
  }

  if (target === "test" && !LOCAL_HOSTS.includes(url.hostname)) {
    throw new DatabaseSafetyError(`${name} must point to localhost when DATABASE_TARGET is test.`);
  }

  // Exact match, without decoding, so "/kotova_test/" or an encoded name cannot slip by.
  const expected = DATABASE_NAMES[target];
  if (url.pathname !== `/${expected}`) {
    throw new DatabaseSafetyError(`${name} must use the database "${expected}" when DATABASE_TARGET is ${target}.`);
  }

  const seen = new Set<string>();
  for (const [key, paramValue] of url.searchParams) {
    const allowedValues = ALLOWED_PARAMS.get(key);
    // The key is not printed: an unexpected key could be part of a mistyped password.
    if (!allowedValues) {
      throw new DatabaseSafetyError(`${name} has a query parameter that is not allowed (only sslmode, channel_binding).`);
    }
    // With a repeated key, `pg` uses the last one, which this check might not have seen.
    if (seen.has(key)) throw new DatabaseSafetyError(`${name} repeats the ${key} parameter.`);
    seen.add(key);
    if (!allowedValues.includes(paramValue)) {
      throw new DatabaseSafetyError(`${name} has an unsupported ${key} value.`);
    }
  }
}

// Validates the environment for one use and returns the URL to connect with.
// Throws DatabaseSafetyError before any connection is made if anything is wrong.
export function checkDatabaseEnv(
  env: DatabaseEnv,
  use: DatabaseUse,
  options: { allowProduction?: boolean } = {},
): SafeDatabaseConfig {
  const target = readTarget(env);

  // Tests must say they are tests. A test run with any other target stops here.
  if (use === "test" && target !== "test") {
    throw new DatabaseSafetyError("automated tests require DATABASE_TARGET=test.");
  }

  // Seeding replaces the data. In production it is done once, by hand, in step 11,
  // and only with an explicit flag. (The app's own reset button is "app" use: it only
  // restores the fictional demo data, which is a feature of the demo.)
  if (use === "seed" && target === "production" && !options.allowProduction) {
    throw new DatabaseSafetyError("seeding production needs the --allow-production flag.");
  }

  const pooled = env.DATABASE_URL;
  const direct = env.DATABASE_URL_UNPOOLED;

  // The URL this use connects with: the app uses the pooled URL, scripts the direct one.
  const needed = use === "app" ? "DATABASE_URL" : "DATABASE_URL_UNPOOLED";
  // Tests need both, because the test server uses one and the test scripts the other.
  const required = use === "test" ? ["DATABASE_URL", "DATABASE_URL_UNPOOLED"] : [needed];
  for (const name of required) {
    if (!env[name]) throw new DatabaseSafetyError(`${name} is not set.`);
  }

  // Check every URL that is set, not only the one in use, so a wrong value is caught
  // early even if this process happens not to need it.
  if (pooled) checkUrl("DATABASE_URL", pooled, target);
  if (direct) checkUrl("DATABASE_URL_UNPOOLED", direct, target);

  const url = use === "app" ? pooled : direct;
  if (!url) throw new DatabaseSafetyError(`${needed} is not set.`);
  return { target, url };
}
