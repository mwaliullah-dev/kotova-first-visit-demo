// The app's database connection: one shared `pg` pool, wrapped by Drizzle.
// The pool is created on first use, not on import, so `npm run build` and the unit tests
// never need a database. The safety guard runs before the pool exists.
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { checkDatabaseEnv } from "./safety";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
// The object a Drizzle transaction callback receives. Code that must run inside one
// transaction (seeding, reset, booking) takes this instead of the shared `db`.
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

// Wraps a pool with Drizzle. Scripts use this with their own pool (direct URL).
export function createDb(pool: Pool): Db {
  return drizzle(pool, { schema });
}

// Kept on globalThis because `next dev` re-runs changed modules: a module-level variable
// would open a new pool on every edit until Postgres runs out of connections.
const cache = globalThis as typeof globalThis & { kotovaDb?: Db; kotovaPool?: Pool };

// The shared database for the app (pooled URL). Throws DatabaseSafetyError, before
// connecting, if DATABASE_TARGET or the URLs are wrong.
export function getDb(): Db {
  if (cache.kotovaDb) return cache.kotovaDb;

  const { url } = checkDatabaseEnv(process.env, "app");
  const pool = new Pool({ connectionString: url });
  // An idle connection can fail (e.g. the server restarts). Without a listener the
  // error would crash the Node process; the pool replaces the connection by itself.
  pool.on("error", (error) => console.error("Idle database connection failed:", error.message));
  cache.kotovaPool = pool;
  cache.kotovaDb = createDb(pool);
  return cache.kotovaDb;
}

// Closes the shared pool. Only the database tests call this, so the test run can exit.
export async function closeDb(): Promise<void> {
  const pool = cache.kotovaPool;
  cache.kotovaPool = undefined;
  cache.kotovaDb = undefined;
  await pool?.end();
}
