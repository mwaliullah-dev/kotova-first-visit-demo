# Build plan: First-visit scheduling check (Kotova take-home demo)

## 1. What we are building

A small browser demo for a cleaning company supervisor. The supervisor books a **new customer's first cleaning ("Ensikäynti")**. The app checks whether the visit fits the cleaner's day, explains each check and suggests alternatives when it does not fit.

- **One workflow:** book a first visit for a new customer.
- **One related exception:** the requested time does not fit (duration, travel, lunch, overlap or working hours). The app shows why and offers alternatives.
- Fictional data only, a "fictional data" banner and a "reset demo data" button. There is no login, so the demo link opens the app directly.
- Finnish-only UI. All UI text lives in one Finnish dictionary (`src/i18n/fi.ts`); source code, names and comments stay in English.

**Priority:** a working engine and UI come first. Infrastructure is added only after the core works. This is a take-home demo, not a production platform.

### Why this problem (for the README)

Kotova's public pages say first cleanings usually take about 50% longer than regular ones ([FAQ](https://kotova.fi/usein-kysyttya/)). They also say cleaners average two sites a day with a 30-minute lunch between them ([Työpaikat](https://kotova.fi/tyopaikat/)). If a first visit is booked with the regular duration, or without room for travel and lunch, the next customer's visit is put at risk. This demo shows how I would approach that. It does **not** claim Kotova's current system has this problem.

### Worked example (used in unit, API and E2E tests)

- A regular visit takes 2 h, so the first visit takes 3 h (+50%). Travel takes 15 min, lunch 30 min, and working hours are Mon–Fri 08:00–17:00.
- The cleaner already has a visit at **12:15**.
- **Request 09:00–12:00:** the gap to 12:15 is 15 min. Travel uses all 15, so lunch gets **0 min**. The result is a **conflict (lunch)**.
- **Request 08:30–11:30:** the gap is 45 min, which is 15 min travel + 30 min lunch. The booking **fits**.

## 2. Scheduling rules (state these assumptions in the README)

All times are local Helsinki time. Each time is stored as a date (`YYYY-MM-DD`) plus `startMinute` (minutes from midnight), so there are no time zone bugs.

| Check | Rule | Default |
|---|---|---|
| Duration | First visit = regular duration × (1 + extra %), always rounded up to 15 min (also at 0%: 100 → 105) | extra 50%, editable per booking |
| Working hours | Weekdays only; the visit starts at 08:00 or later and ends by 17:00 | 08:00–17:00 |
| Overlap | The new visit must not overlap any of the cleaner's existing visits | — |
| Travel | The gap between consecutive visits must be at least the travel time between their areas | Area table, fallback 15 min |
| Lunch | With 2+ visits that day, at least one gap between visits must leave 30 min or more **after** travel | 30 min |

**Simplifications to state openly:**
- Travel from home to the first visit is not counted.
- Lunch is only required between visits.
- Travel times come from a small table of fictional areas, not from a maps service.

Every check returns `{ id, passed, messageKey, params }`, for example `lunch / failed / "lunch.noRoom" / { availableMinutes: 0, requiredMinutes: 30 }`. The UI turns this into a Finnish sentence using `fi.ts`.

### Suggestions when the booking does not fit

1. **Same cleaner, same day, another time:** try start times in 15-min steps, closest to the requested time first. Show up to 3 that pass all checks.
2. **Same time, another cleaner:** run all checks for each other cleaner. Rank the ones that pass by **total added travel**: travel from their previous visit to the new one, plus travel from the new one to their next visit, minus the travel they already had between those two visits. Ties go to the cleaner with fewer visits that day, then by name (so the order is stable). Show a reason, for example "Adds 10 min travel, 1 visit that day".
   Only travel between actual visits counts, because travel from home is excluded (section 2). The edge cases work like this:
   - **No previous visit:** added travel = travel to the next visit.
   - **No next visit:** added travel = travel from the previous visit.
   - **No visits that day:** added travel = 0.
3. **Another day:** check the next 5 weekdays for the same cleaner. Try the requested time first, otherwise the earliest time that fits.

### Engine design

The engine is **pure functions**: data goes in and a result comes out, with no database, no `fetch` and no `Date.now()`. This makes it easy to unit test. The same functions could later handle sick-leave cover, meaning re-placing a sick cleaner's visits. **Sick cover is not built**; it is listed as a next step.

```
src/lib/scheduling/
  types.ts        // Visit, Cleaner, Settings, CheckResult, Suggestion
  time.ts         // minute helpers, overlaps(), 15-min rounding
  duration.ts     // firstVisitDuration()
  checks.ts       // checkWorkingHours, checkOverlap, checkTravel, checkLunch, checkAll
  suggest.ts      // suggestSameCleaner, suggestOtherCleaners, suggestOtherDays
  *.test.ts       // Vitest tests next to each file
```

## 3. Data: sample data first, database later

- **Steps 1–9** use fictional data in TypeScript files (`src/data/sample.ts`). A small store module (`src/data/store.ts`) holds bookings in memory. The API routes only call store functions such as `getDay()`, `getCustomer()`, `addVisit()` and `resetDemo()`.
- **Step 10** swaps the inside of `store.ts` to PostgreSQL with Drizzle, keeping the same function names, so the API and UI do not change. This step is needed because in-memory data is lost between serverless calls on Vercel. The job ad also stresses databases. (Done: all data now lives in PostgreSQL; the in-memory store no longer exists.)
- Sample dates are calculated from "today" **in the `Europe/Helsinki` time zone**, not the server's local time zone (Vercel and CI run in UTC). They cover this week's and next week's weekdays, so the demo never goes stale. Use `Intl.DateTimeFormat` with `timeZone: 'Europe/Helsinki'` to get today's `YYYY-MM-DD`, then do the weekday maths on date strings. One day must reproduce the worked example.
- Every sample day must be a valid schedule: each cleaner's day passes all scheduling checks, and every sample visit ends by 17:00. An automated unit test enforces this.

**Data shape** (also the later DB tables):

| Table | Columns |
|---|---|
| `areas` | id, name |
| `travel_times` | fromAreaId, toAreaId, minutes |
| `cleaners` | id, name |
| `customers` | id, name, areaId, regularMinutes, isNew |
| `visits` | id, customerId, cleanerId, date, startMinute, durationMinutes, kind (`regular` or `first`); a partial unique index allows one `first` visit per customer |
| `settings` | firstVisitExtraPercent, lunchMinutes, defaultTravelMinutes, workStartMinute, workEndMinute, sampleDataDate (step 11b); exactly one row |

## 4. Tech stack

| Part | Choice | Why |
|---|---|---|
| App | Next.js (App Router) + TypeScript | Familiar stack; API route handlers live in `src/app/api/.../route.ts` |
| Validation | `zod` | One small, common library for checking API input |
| Unit tests | Vitest | Fast, and TypeScript works without extra setup |
| E2E tests | Playwright | A few focused UI and API tests |
| CI/CD | GitHub Actions | On every push and pull request: lint, types, unit, build, then migrate and seed a `postgres:16` service, database tests and Playwright. A `deploy` job deploys to Vercel after all of that passes on a push to `main` (step 11) |
| Database (step 10) | PostgreSQL + `drizzle-orm` with the `pg` driver, `drizzle-kit` as a dev dependency, hosted on Neon | Same driver locally and in production; `drizzle-kit` generates and runs migrations |
| Hosting | Vercel (region `fra1`, deployed only from CI) + Neon (PostgreSQL 16, AWS Frankfurt) | Free tiers and a simple Next.js deploy |
| UI text | One plain Finnish dictionary (`src/i18n/fi.ts`) | No library needed for a small Finnish-only UI |

## 5. API

Invalid input returns `400` with the zod errors.

| Method + path | Purpose |
|---|---|
| `GET /api/schedule?date=YYYY-MM-DD` | Cleaners, their visits, those visits' customers and the settings for a day. Refreshes stale sample data first (step 11b) |
| `GET /api/customers?new=true` | New customers who still need a first visit (a customer disappears from this list once their first visit is booked) |
| `POST /api/bookings/check` | Body: customerId, cleanerId, date, startMinute, extraPercent. Returns duration, checks, feasible and suggestions. Saves nothing. Refreshes stale sample data first (step 11b) |
| `POST /api/bookings` | Re-runs all checks on the server. Returns `201` if the booking fits, or `409` with the failed checks if it does not. Also returns `409` if the customer already has a first visit booked |
| `POST /api/demo/reset` | Restores the sample data and removes all bookings. Returns `{ ok: true, workedExampleDate }` |

## 6. Build steps (one Claude Code session each)

For every step: keep the diff small, read it, run the acceptance checks, then commit it yourself. Claude Code suggests a commit message but does not commit. If you cannot explain a file, ask Claude Code to explain it before moving on.

**Step 0: Repo (you do this).** Create a GitHub repo and copy `PLAN.md` and `CLAUDE.md` into its root.

**Step 1: Scaffold.** Run `create-next-app` (TypeScript, App Router, ESLint, `src/`). Add Vitest, the scripts `dev`, `build`, `start`, `lint`, `typecheck` and `test`, `.nvmrc` (22) and a short README.
✅ `npm ci && npm run lint && npm run typecheck && npm test && npm run build` all pass.

**Step 2: Engine types, time helpers and duration.**
✅ Tests: 120 → 180 min at 50%; 90 → 135; 100 → 150; 0% returns the regular duration; rounding goes up to 15 min.
   Note: the regular duration is returned unchanged at 0% only when it is already a multiple of 15 min; rounding always applies (100 min at 0% → 105).

**Step 3: Engine checks with explanations.**
✅ Tests pass and fail for each check, and cover the worked example: 09:00 fails on lunch with `availableMinutes: 0`, and 08:30 passes all checks.

**Step 4: Engine suggestions.**
✅ Tests: the worked example suggests 08:30 first; other cleaners are ranked by total added travel and show their reasons; added travel is correct between two visits, with no previous visit, with no next visit and with no visits (0); the another-day search skips weekends.

**Step 5: Sample data and in-memory store.** Add `src/data/sample.ts` and `src/data/store.ts`, as described in section 3.
✅ A unit test loads the worked-example day from the store. A unit test checks that every sample day passes all scheduling checks and every sample visit ends by 17:00. A unit test with a fixed instant (`2026-12-01T23:30:00Z`, which is already 2.12. in Helsinki) gets `2026-12-02` as today.

**Step 6: API routes.** Build the routes from section 5. Use zod validation and keep the handlers thin: they validate input, load data, call the engine and return JSON.
✅ The worked example gives:
- `POST /api/bookings/check` at 09:00 → lunch fails and 08:30 is suggested.
- `POST /api/bookings` at 09:00 → **409**.
- `POST /api/bookings` at 08:30 → **201**, and the customer is no longer in `GET /api/customers?new=true`.
- `POST /api/bookings` again for the same customer, at any time → **409** (they already have a first visit).

**Step 7: UI.** Build:
- a day schedule with one column per cleaner
- a booking form with customer, cleaner, date, time in 15-min steps and an extra % field
- a result panel that lists each check with ✓/✗ and its sentence
- suggestion buttons that fill in the form
- the "fictional data" banner and a "reset demo data" button

All UI text goes through `src/i18n/fi.ts` (added in 7a). Check and suggestion sentences are built from the engine's `messageKey` + `params`.

✅ The worked example works end to end by clicking.

#### Design brief (applies to Step 7d)

- **Technical:** CSS Modules, no new dependencies, Finnish text only via `fi.ts`, light mode only (`color-scheme: light`), system font stack.
- **Colours,** defined as CSS variables in one file:
  - Navy `#213F80`: header (sampled from kotova.fi)
  - Royal blue `#4054B2`: interactive elements, existing visits
  - Golden yellow `#F4B400`: only as a fill with navy text
  - Emerald `#107052`: passed checks, booked first visit
  - Red `#B42318`: failed checks
  - Off-white `#F7FAFD`: page background
  - White: cards
  - Secondary text has at least 4.5:1 contrast.
- **Layout:** compact header; form and result above the fold on a laptop; two columns on wide screens, stacked below about 700px; body text at least 14px.
- **Form:** the start time is a dropdown in 15-min steps within working hours. The extra % label is "Ensikäynnin lisäaika (%)". "Varaa" is enabled only when the latest check passed and nothing has changed since.
- **Results and suggestions:** each check shows an icon, a status word and a colour. Each suggestion card shows its reason (added travel, visits that day). There is no "show all options" feature.
- **Timeline:** one column per cleaner. Hours come from the settings, and the visible range extends if a checked block falls outside them. A block's position comes from `startMinute` and `durationMinutes`. Block states, each labelled with text:
  - royal blue, solid: existing regular visit
  - red, dashed, "Ei sovi": checked, does not fit
  - yellow, dashed, "Ehdotus": checked, fits, not booked
  - emerald, solid, "Varattu": booked first visit
- **Previews** appear only after a check, are cleared when any form field changes, and are drawn semi-transparent on top of existing blocks.
- No features beyond this plan. Do not refactor unrelated code.

**Step 7d: Visual design.** Apply the design brief above in small substeps. Only markup, CSS and `fi.ts` change (plus the preview hand-off in 7d-4). Booking behaviour, the scheduling rules, the API contracts and the concurrency protections stay unchanged. Each substep runs lint, typecheck, unit tests and build, and the worked example is clicked through in the browser.

- **7d-1: Theme, header, layout and form.** Colour variables, light mode only and the system font in `globals.css`. A compact navy header holding the demo notice and the reset button. Two columns on wide screens, stacked below about 700px. Styled form fields and buttons, and the label "Ensikäynnin lisäaika (%)".
- **7d-2: Check results and suggestion cards.** Each check row gets an icon, a status word and a colour. Suggestions become clickable cards with their reason. Restyled booking confirmation.
- **7d-3: Timeline.** One column per cleaner with an hour axis from the settings. Visits are positioned blocks: royal blue for regular visits, emerald "Varattu" for booked first visits. Visit times stay readable as text.
- **7d-4: Check previews.** `BookingPanel` passes the latest checked visit up to `BookingApp`. The timeline draws it as a red "Ei sovi" or yellow "Ehdotus" dashed, semi-transparent block, extends the visible range if needed, and clears it when any form field changes.

✅ Each substep: lint, typecheck, unit tests and build pass, and the worked example works by clicking. After 7d-4: 09:00 shows a red "Ei sovi" preview, choosing 08:30 shows a yellow "Ehdotus" preview, and after "Varaa" an emerald "Varattu" block appears.

**Step 8: Finnish UI text review.** Review all Finnish text in `fi.ts` and keep it short, simple and consistent. Format dates with `Intl.DateTimeFormat('fi-FI')` (1.12.2026) and show 24-hour times (klo 9.00) the same way everywhere. Move any remaining hard-coded UI strings into `fi.ts`.
✅ No hard-coded UI strings are left outside `fi.ts`, and dates and times use the same Finnish format everywhere.

**Step 9: Playwright (few and focused) and GitHub Actions CI.**
- UI: worked example → lunch conflict and red preview → click the 08:30 suggestion → the check re-runs and the yellow preview appears → click "Varaa" → the emerald block appears. Tests assert text, never colours.
- UI: reset restores the sample data.
- UI, concurrency (deferred from step 7b; delay or fail the API with Playwright's `page.route`):
  - With a delayed booking response, clicking "Varaa" repeatedly sends only one `POST /api/bookings`.
  - While a booking is being saved, every form field, "Tarkista" and "Palauta demotiedot" are disabled.
  - While a reset is in progress, the form fields, "Tarkista" and "Varaa" are disabled.
  - After a failed booking or reset request, an error is shown and the controls work again.
- API: `409` at 09:00 and `201` at 08:30, sent directly to the API (the server must not trust the UI). `400` for a bad date or minute, a negative %, or an unknown customer. A second first-visit booking for the same customer → `409`, and the customer is gone from the new-customer list.
- CI workflow: `npm ci` → lint → typecheck → unit → build → Playwright, uploading the report if it fails.

✅ Tests pass locally and CI is green. Break a test on purpose to check CI goes red, then revert it.

**Step 10: PostgreSQL + Drizzle (new for you, so Claude Code explains each part).** Create a separate Neon project `kotova-minidemo-dev` (branch `development`, database `kotova_dev`) for local use; the production project `kotova-minidemo-prod` (database `kotova_prod`) is created only in step 11. Automated tests use Postgres 16 in Docker locally and a `postgres:16` service in CI (database `kotova_test`, localhost only). Install `drizzle-orm` and `pg`, plus `drizzle-kit`, `@types/pg` and `tsx` (runs the TypeScript seed script) as dev dependencies. Neon gives two connection URLs:
- `DATABASE_URL` is the **pooled** URL, used by the app for queries (`src/db/index.ts`).
- `DATABASE_URL_UNPOOLED` is the **direct** URL, used by `drizzle.config.ts` for migrations and by `db:seed`.

Migrations need a direct connection because the pooler does not support every session feature they use. In CI and with local Postgres, both variables point to the same database.

Add `drizzle.config.ts`, `src/db/schema.ts` and `src/db/index.ts` (one shared `pg` pool). Add `db:generate`, which writes SQL migration files you commit, `db:migrate`, and `db:seed`, which loads the same sample data. Rewrite the inside of `store.ts` to use the database. `resetDemo()` deletes all rows, then re-seeds, inside one transaction. The in-memory `withBookingLock()` only protects one server process, so make the database protect concurrent bookings across several server instances too: no duplicate first visit for a customer and no overlapping visits for a cleaner. Agree the approach before implementing it. Update the CI workflow so it:
1. starts a `postgres:16` service container
2. runs `db:migrate`
3. runs `db:seed` (fictional data)
4. runs the Playwright tests against that database

Add one Playwright API test: make a booking, call reset, then check the day's visits match the original sample data exactly. The same visit count means there are no duplicates and the new booking is gone.

**Database safety (agreed for step 10):**
- Every process sets `DATABASE_TARGET` (`development`, `test` or `production`) explicitly; `NODE_ENV` is never used to pick a database. Each target has its own database name and credentials.
- `src/db/safety.ts` checks the target and the URLs before any connection, migration, seed, reset or test run: the database name must match the target, test URLs must point to localhost, and tests require `DATABASE_TARGET=test` with both URLs set. Errors never print a URL.
- `src/db/env.ts` loads only the target's file (`.env.local` for development, `.env.test.local` for tests; production has no file). Seeding production needs `--allow-production` (step 11 only).
- CI gets only a throwaway local Postgres URL; production credentials live only in Vercel.
- Concurrency: the advisory lock (`pg_advisory_xact_lock`), the feasibility check, the visit insert and the customer update run in one transaction; reset takes the same lock. A partial unique index allows one first visit per customer. Concurrency is tested in database integration tests (`npm run test:db`), not Playwright.
- Builds and `npm test` need no database. Playwright keeps `reuseExistingServer: false`, its own port and an explicit local `baseURL`.

**Substeps:** 10a config, safety guard and dependencies · 10b schema, migration and pool · 10c seed and reset · 10d store on PostgreSQL with the transaction lock (minimal route changes allowed if needed for one transaction, with unchanged API contracts) · 10e Playwright isolation, reset test and CI · 10f Neon development database (`kotova-minidemo-dev`, branch `development`, database `kotova_dev`) and final regression. The Step 9a `resetDemo()` date logic is kept; the UI midnight issue stays in step 11.
✅ Read the generated SQL and check it matches the schema. All tests, including the reset test, pass locally and in CI, and the API contracts and UI are unchanged.
**Status: Step 10 complete (10a–10f).** Migrations and seeding run twice on Neon `kotova_dev` without duplicates; a smoke check against it passed (sample data, checks, 409/201, duplicate first visit, reset). 146 unit, 16 database and 11 Playwright tests pass on the local `kotova_test`, CI is green, and the test runners refuse any target other than `test`.

**Step 11: Deploy.** Deploy the demo to Vercel with the separate Neon production database, keep its sample data current without losing bookings, and deploy only from CI. Original requirements, kept: the deployed demo keeps showing sample visits for this week and next week, including the worked-example day; refreshing the sample data never deletes visits that users booked; only "reset demo data" removes user bookings. The UI midnight issue deferred from step 10 is fixed here.

- **11a: Plan.** This text; PLAN.md and CLAUDE.md agree.
- **11b: Sample-data refresh and the UI midnight fix.**
  - `settings.sample_data_date` (nullable `date`) stores the Helsinki day the sample data was built for. Seeding and reset set it; reset is otherwise unchanged (Step 9a date logic kept).
  - The refresh runs lazily, on the first request of a new Helsinki day: `GET /api/schedule` and `POST /api/bookings/check` call `ensureSampleDataCurrent()` (one small read when current), and `POST /api/bookings` refreshes inside its own locked transaction before re-running every check. The refresh takes the existing booking lock and re-checks the date inside it, so it runs once, never overlaps a booking or a reset, and works for direct API calls and tabs left open overnight. A `null` date (a database from before 11b) counts as stale.
  - The refresh replaces only generated sample visits (`kind = 'regular'`) on cleaner-days without a booking, with the sample plan for today's window; cleaner-days with a booking keep all their visits, so every booking keeps the context it was checked against. Customers are never changed by a refresh.
  - The UI reads `workedExampleDate` from the reset response and switches to that day.
  - Accepted limitations: a cleaner-day with a booking keeps its old sample visits; the new-customer list refills only on reset; a booked worked-example customer stays unavailable until reset.
  - ✅ Database tests: refresh on a later Helsinki day, bookings and their cleaner-day kept, repeated and concurrent refreshes without duplicates, no change when current, a `null` date refreshed, a booking on a new day without a prior schedule request, refreshed days pass every scheduling check. The existing reset E2E test also checks the UI returns to the worked-example day. All earlier tests still pass.
  - Status: implemented and committed (`3735363`).
- **11c: Neon production database (by hand).** Create the Neon project `kotova-minidemo-prod` (branch `production`, database `kotova_prod`, PostgreSQL 16, AWS Frankfurt). From the shell, with the direct URL typed into a hidden prompt and saved in no file: `DATABASE_TARGET=production npm run db:migrate`, then once `DATABASE_TARGET=production npm run db:seed -- --allow-production` (destructive: it replaces all data). Deployments never migrate, seed or reset production automatically.
  - ✅ Migrations applied (a second run applies nothing) and the sample data loaded once.
  - Status: done (PostgreSQL 16, AWS Frankfurt; no production URL saved in any local file).
- **11d: Vercel and GitHub settings.** Link a Vercel project with the CLI (`vercel link`), **without connecting a Git repository**, and commit `vercel.json` with `"git": { "deploymentEnabled": false }` (no Git-triggered deployments) and `"regions": ["fra1"]` (functions next to the Frankfurt database). Pin Node.js 22 with `"engines": { "node": "22.x" }` in `package.json`: Vercel uses `engines` before its dashboard setting, and the earlier `>=22` would let it pick a newer major version. In Vercel, set the production variables `DATABASE_TARGET=production` and `DATABASE_URL` (the **pooled** `kotova_prod` URL), marked sensitive; the direct URL is not stored in Vercel. Production database credentials live only in Vercel (apart from the one-off 11c shell commands) and never reach GitHub Actions. The Vercel deployment credentials are stored as GitHub **repository** secrets (`VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`), used only by the `deploy` job, never by the test job; repository visibility is unchanged.
  - ✅ Vercel shows no connected Git repository and the production variables are set.
  - Status: `vercel.json` and `engines` committed (`2da4fda`); the Vercel and GitHub settings are made by hand outside the repository, so they are confirmed with 11f.
- **11e: Continuous deployment in CI.** A separate `deploy` job in the existing workflow, after every existing check passes (`needs`), only for a push to `main` (never pull requests or other branches). It runs a pinned Vercel CLI version with `npx` (`vercel@68.5.0`, no third-party actions) and `vercel deploy --prod --yes --token …`, so the build runs on Vercel with Vercel's production variables, not on the GitHub runner. Deployments are serialized with a job `concurrency` group that never cancels a running deployment, and the job waits until the deployment has finished before it ends (and releases the group). Concurrency alone does not guarantee commit order, so immediately before deploying the job checks (with `gh api` and the read-only `GITHUB_TOKEN`) that its commit is still the current `main` HEAD and skips the deployment otherwise. The test job keeps using only the throwaway CI test database.
  - ✅ A pull request or another branch runs the checks but no deployment; a push to `main` deploys only after the checks pass.
  - Status: workflow committed (`2da4fda`); its acceptance is confirmed together with 11f.
- **11f: Verify live.** Push to `main` and watch the checks, then the deployment.
  - ✅ The demo link loads, the worked example works (409 at 09:00, 201 at 08:30) and reset works. Two quick pushes deploy in order, the older one skipped if outdated. On a later day the sample dates are current and earlier user bookings are still there (shown by the 11b database tests, and checked again live on a later day).
  - Status: **outstanding.** The live demo is at https://kotovademo.vercel.app/, but the latest deployment and these live checks are not yet confirmed.

**Step 12: README.** Write `README.md` as described in section 7. It covers what the app is, the demo link, how to run it locally, how to run the tests, how to deploy, and the project structure.
✅ A friend can clone the repo and run the app from the README alone.
**Status: Step 12 complete.** `README.md` is written and committed. Its local Docker setup instructions have not been executed. PLAN.md and CLAUDE.md were updated afterwards to match the final implementation.

**Optional, only if time allows:** use Docker Compose for local Postgres (`postgres:16` + a `migrate` service on `node:22-alpine`) instead of the Neon `kotova-minidemo-dev` project. Not built; listed in the README as a future improvement.

## 7. README (written in step 12, done)

`README.md` is the reviewer-facing document. It is written entirely in English (American spelling); the app's UI stays Finnish-only. The descriptive write-up comes first and stays short; setup and reference sections follow below it.

1. **Title, author, live demo and repository links.**
2. **Motivation and research:** the two Kotova pages, why first visits were chosen over sick-leave cover, framed as "how I would approach this", not as a gap in Kotova's tools.
3. **What the demo does:** the workflow, the checks, the three kinds of suggestions, booking, the timeline and the demo data.
4. **Worked example:** the example from section 1, in the UI and through the API.
5. **Technology and architecture:** the stack table and key decisions:
   - a pure rule engine
   - the server re-checks every booking
   - times stored as minutes from midnight, "today" in Helsinki
   - PostgreSQL behind the same store functions
   - one transaction with `pg_advisory_xact_lock` for every booking, reset and refresh. This prevents overlaps by serializing check-and-save across server instances (there is no database overlap constraint)
   - a partial unique index for one first visit per customer
   - separate development, test and production databases behind the safety guard
   - CI quality gates before deployment
6. **Business rules and assumptions:** the table from section 2, and researched facts kept apart from demo assumptions.
7. **AI-assisted development:** ChatGPT and Claude Code assistance, kept apart from the developer's own decisions, reviews and verification. PLAN.md and CLAUDE.md are the working documents.
8. **Known limitations:**
   - fictional data
   - simplified travel and lunch rules
   - the refresh limitations from 11b
   - no authentication
   - one shared demo database
9. **Possible future improvements** (possibilities only, not to be built):
   - a more compact suggestions layout with less vertical whitespace
   - sick-leave replacement that reuses the engine
   - real travel times
   - authentication and authorization
   - customer appointment preferences
   - visits that need several cleaners
   - advanced scheduling rules
   - production data management
   - Docker Compose for local development
10. **Running locally, testing, API, CI/CD and deployment, project structure.**

## 8. Out of scope

Sick cover, real customer data, a real maps or travel API, login and user roles, a mobile app, and email or SMS notifications.
