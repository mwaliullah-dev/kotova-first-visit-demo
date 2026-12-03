# CLAUDE.md

## Project

This is a take-home demo for a cleaning company. A supervisor books a new customer's first cleaning ("Ensikäynti"). The app checks whether the visit fits the cleaner's day, explains each check and suggests alternatives. The checks are:
- duration (+50%)
- travel
- lunch
- overlaps
- working hours

All data is fictional. The full design and the list of steps are in **PLAN.md**. `README.md` (step 12) is the reviewer-facing write-up.

**Status:** steps 1–12 are done. Only the step 11f live production checks are still outstanding (see PLAN.md). No further application development is planned. The README's future improvements are possibilities only: do not build them.

**Keep the scope tight.** This is a convincing demo, not a production platform. Build the engine and UI first. Add infrastructure only in the PLAN.md step that asks for it.

**Do not expand the scope.** The app has exactly one workflow (booking a first visit) and one exception (it does not fit). Do not add pages, features, settings screens or extra workflows that PLAN.md does not list, even small ones. If you think something is missing, suggest it in one line and wait.

## Who you are working with

The user is a junior full-stack developer who must be able to explain every line in an interview. They know React, Next.js, TypeScript, Next.js API routes, PostgreSQL, Playwright, GitHub Actions and AWS. They have used Drizzle in an existing project, but they have **not** set up Drizzle, a database connection, Vercel or Neon from scratch. They are used to AI chat tools rather than coding agents, so large changes are hard for them to review.

## How to work

1. **Do one PLAN.md step per session.** At the start, say which step you are on and list in 3–6 bullets what you will change. Wait for the user's "ok" before writing code.
2. **Keep diffs small.** Aim for under about 200 changed lines per step. If a step is bigger, split it and stop after the first part.
3. **Explain what you did.** After making changes, list each file you touched, what it does and why. Explain anything new to the user (Drizzle config, migrations, the `pg` pool, Neon, Vercel, CI services) step by step, in plain language, including why each step is needed.
4. **Run the step's acceptance checks** from PLAN.md and show the results. Never say something works without running it.
   - Never pipe verification command output through `tail`, `head` or other output-truncating commands.
   - Show the complete command output.
   - Chain verification commands with `&&` so execution stops immediately if one fails.
5. **Do not add dependencies** beyond those in PLAN.md section 4 without asking first and saying why.
6. **Ask before anything destructive.** This includes dropping tables, deleting files, rewriting git history, and changing CI or deploy settings outside the current step.
7. **Do not commit.** At the end of each step, suggest a short commit message, and the user commits. Never commit `.env` files.

## Code style

- Prefer simple, conventional code over clever code. Use small files, clear names and early returns.
- Start each file with a short comment saying what it is for. Comment the *why* of every rule and every non-obvious line.
- Use TypeScript `strict` and no `any`. Shared types live in `src/lib/scheduling/types.ts`.
- The scheduling engine in `src/lib/scheduling/` is **pure**. It has no database, no `fetch`, no `Date.now()` and no Next.js imports. Pass everything in as arguments.
- API routes only reach data through `src/data/store.ts`. Since step 10 the store uses PostgreSQL. Bookings, resets and sample-data refreshes run inside `withBookingLock(tx => …)`: one transaction that first takes `pg_advisory_xact_lock`, and every read and write in it uses `tx`, never the shared pool. The lock is transaction-scoped (released on commit or rollback), so it works through Neon's pooled connections. It serializes check-and-save across server instances. Overlapping visits are prevented this way, not by a database constraint.
- Keep API route handlers thin: validate with zod, load data from the store, call the engine and return JSON.
- The server always re-runs every check before it saves a booking. Never trust the client.
- Store a time as a `date` (YYYY-MM-DD) plus `startMinute` (minutes from midnight, local Helsinki time). Do not use time zones or `Date` maths for times of day.
- When sample data needs "today", calculate it in the `Europe/Helsinki` time zone (`Intl.DateTimeFormat` with `timeZone`), never the server's local time zone. Vercel and CI run in UTC.
- The UI is Finnish-only. All UI text goes through `src/i18n/fi.ts`; keep it short and simple. Engine results carry `messageKey` + `params`, never finished sentences. Source code, names and comments stay in English.

## Domain rules (the defaults live in settings)

- First visit duration = regular duration × (1 + 50%), always rounded up to 15 min (also at 0%: 100 → 105). The % can be edited per booking.
- Working hours are Mon–Fri 08:00–17:00.
- The gap between consecutive visits must be at least the travel time between their areas (fallback 15 min).
- With 2 or more visits in a day, at least one gap must leave 30 min or more for lunch after travel.
- Alternative cleaners are ranked by total added travel (to the new visit plus on to their next visit), then by fewest visits that day, then by name. Only travel between actual visits counts: with no previous visit, count only travel to the next visit; with no next visit, count only travel from the previous visit; with no visits that day, count 0.
- **Worked example (keep it passing in the unit, API and E2E tests):** the cleaner already has a visit at 12:15, and a first visit of 3 h is requested.
  - 09:00 fails on lunch (0 min left), and `POST /api/bookings` returns **409**.
  - 08:30 fits, and `POST /api/bookings` returns **201**.
- **A customer gets only one first visit.** After a successful booking, the customer disappears from the new-customer list. The server rejects another first-visit booking for that customer with **409**. A partial unique index (`visits_one_first_visit_per_customer`) also makes the database refuse a second first visit. This is covered by API and database tests.
- **Sample data stays current, bookings stay (step 11).** On the first request of a new Helsinki day, the sample visits (`kind = 'regular'`) on cleaner-days without a booking are replaced with the current week's and next week's sample plan, under the booking lock. A refresh never deletes a booking, never changes customers, and leaves cleaner-days with a booking as they are. Only "reset demo data" removes bookings.

## Tests

- Unit tests: Vitest, next to the files they test (engine, sample data, safety guard, timeline). Cover each rule passing and failing. They need no database.
- Sample data: a unit test checks that every sample day passes all scheduling checks and every sample visit ends by 17:00.
- Database integration tests (`*.db.test.ts`, `npm run test:db`): store, booking lock, concurrent bookings, the one-first-visit index, reset and the sample-data refresh. They use the local `kotova_test` only.
- E2E and API tests: Playwright (Chromium only), **a few focused tests only**: those listed in PLAN.md step 9, plus the step 10 reset test. Do not add more without asking.

## Do not

- Build sick-leave cover. It appears in the README as a next step only.
- Add login or authentication.
- Use real people, addresses or customer data.
- Write anything that claims Kotova's real system has this problem.

## Commands

```bash
npm run dev                 # local app on http://localhost:3000
npm run lint && npm run typecheck
npm test                    # Vitest unit tests (no database)
npm run test:db             # database integration tests (local kotova_test only)
npm run test:e2e            # E2E + API tests (local kotova_test only; run `npm run build` first)
npx playwright install chromium   # once, for test:e2e (CI adds --with-deps)
# from step 10:
npm run db:generate                          # create a SQL migration from schema changes (never connects; needs .env.test.local)
DATABASE_TARGET=test npm run db:migrate      # apply migrations (uses DATABASE_URL_UNPOOLED)
DATABASE_TARGET=test npm run db:seed         # replace all data with the fictional sample data
# db:migrate and db:seed always need DATABASE_TARGET; use development for kotova-minidemo-dev.
```

From step 10, three variables go in `.env.local` (development, Neon project `kotova-minidemo-dev`, branch `development`), and `.env.example` lists them without values:
- `DATABASE_TARGET`: `development`, `test` or `production`. Always explicit; never infer it from `NODE_ENV`.
- `DATABASE_URL`: Neon's **pooled** URL, used by the app for queries.
- `DATABASE_URL_UNPOOLED`: Neon's **direct** URL, used only by `drizzle-kit` migrations and the seed script.

Automated tests use `.env.test.local` (local Docker Postgres 16, database `kotova_test`) and set `DATABASE_TARGET=test` themselves. Production URLs live only in Vercel, never in a local file or GitHub Actions.

**Deployment (step 11):** production deploys only from the CI `deploy` job after every check passes on a push to `main`; Vercel has no Git integration (`git.deploymentEnabled: false` in `vercel.json`, region `fra1`). Deployments run one at a time (a `concurrency` group that never cancels), and the job skips deploying if its commit is no longer `main`'s HEAD. The job uses the GitHub repository secrets `VERCEL_TOKEN`, `VERCEL_ORG_ID` and `VERCEL_PROJECT_ID`, never production database URLs. Node.js is pinned to 22 by `engines` (`22.x`) in `package.json`, which Vercel follows. Deployments never migrate, seed or reset production: that is done once, by hand, from the shell (step 11c), with `DATABASE_TARGET=production` (and `--allow-production` for the destructive seed).

**Database safety:** every connection, migration, seed, reset and test run goes through `src/db/safety.ts` first. Never weaken or bypass it, and never print a database URL. `drizzle-kit` and `tsx` are dev dependencies.
