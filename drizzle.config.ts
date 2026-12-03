// Configuration for drizzle-kit, the command-line tool that writes SQL migration files
// from src/db/schema.ts (`db:generate`) and applies them to a database (`db:migrate`).
//
// drizzle-kit does not read .env files, so the database settings are loaded explicitly
// for DATABASE_TARGET and checked by the safety guard before drizzle-kit can connect.
// Migrations use the direct (unpooled) URL: Neon's pooler does not support every
// session feature migrations use.
import { defineConfig } from "drizzle-kit";
import { loadDatabaseEnv } from "./src/db/env";
import { checkDatabaseEnv } from "./src/db/safety";

loadDatabaseEnv();
const { url } = checkDatabaseEnv(process.env, "migrate");

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts", // added in step 10b
  out: "./drizzle", // generated SQL migrations, committed to git
  dbCredentials: { url },
  // Ask before running statements that could lose data.
  strict: true,
});
