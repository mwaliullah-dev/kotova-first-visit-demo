// Loads the database settings for tools that do not read .env files themselves:
// drizzle-kit, the seed script and the test runners. (Next.js loads its own .env files.)
//
// The file is chosen by DATABASE_TARGET, which must already be set (by the npm script,
// the shell or CI). So a test run only ever reads .env.test.local and can never pick up
// the development URLs from .env.local by accident.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { DatabaseSafetyError, readTarget, type DatabaseEnv, type DatabaseTarget } from "./safety";

// The env file for each target. Production has none on purpose: its URLs live only in
// Vercel, and the one-off step 11 commands get them from the shell.
export const ENV_FILES: Record<DatabaseTarget, string | null> = {
  development: ".env.local",
  test: ".env.test.local",
  production: null,
};

// Only these keys are copied from the file, so loading it changes nothing else.
const DATABASE_KEYS = ["DATABASE_URL", "DATABASE_URL_UNPOOLED"] as const;

// Copies the target's database URLs from its env file into `env` and returns the target.
// Values already set (CI's workflow env, or the shell) win, as in Next.js and Node's
// --env-file. A missing file is not an error here: in CI the values come from the
// workflow. Either way, checkDatabaseEnv() must run next and rejects missing or wrong URLs.
export function loadDatabaseEnv(env: DatabaseEnv = process.env, cwd: string = process.cwd()): DatabaseTarget {
  const target = readTarget(env);
  const file = ENV_FILES[target];
  if (!file) return target;

  const path = join(cwd, file);
  if (!existsSync(path)) return target;

  const values = parseEnv(readFileSync(path, "utf8"));
  // A file that says it belongs to another target is in the wrong place.
  if (values.DATABASE_TARGET !== undefined && values.DATABASE_TARGET !== target) {
    throw new DatabaseSafetyError(`${file} sets DATABASE_TARGET to a different target than ${target}.`);
  }
  for (const key of DATABASE_KEYS) {
    const value = values[key];
    if (env[key] === undefined && value !== undefined) env[key] = value;
  }
  return target;
}
