// `npm run db:seed`: replaces all data in the target database with the fictional sample
// data. Run with tsx (TypeScript without a build step).
//
// DATABASE_TARGET must be set by the caller, e.g. `DATABASE_TARGET=test npm run db:seed`.
// The URLs are loaded from that target's env file and checked by the safety guard before
// any connection. Seeding production also needs `-- --allow-production` (step 11 only).
import { Pool } from "pg";
import { todayInHelsinki } from "../src/data/sample";
import { loadDatabaseEnv } from "../src/db/env";
import { createDb } from "../src/db/index";
import { checkDatabaseEnv } from "../src/db/safety";
import { replaceWithSampleData } from "../src/db/seed";

async function main(): Promise<void> {
  const allowProduction = process.argv.includes("--allow-production");
  loadDatabaseEnv();
  // Seeding writes, so it uses the direct URL ("seed" use).
  const { target, url } = checkDatabaseEnv(process.env, "seed", { allowProduction });

  const pool = new Pool({ connectionString: url });
  try {
    // "Today" in Helsinki, never the machine's time zone (CI runs in UTC).
    const today = todayInHelsinki(new Date());
    const exampleDate = await createDb(pool).transaction((tx) => replaceWithSampleData(tx, today));
    console.log(`Seeded the ${target} database. Worked example: ${exampleDate}.`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  // Only the message: never print the URL or the whole error object.
  console.error(error instanceof Error ? error.message : "Seeding failed.");
  process.exitCode = 1;
});
