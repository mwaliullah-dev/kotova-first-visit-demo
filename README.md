# Kotova first-visit demo

**Author:** Waliullah Raeesy

- **Live demo:** https://kotovademo.vercel.app/
- **Repository:** https://github.com/mwaliullah-dev/kotova-first-visit-demo

A small web app for a cleaning-company supervisor who books a **new customer's first cleaning** ("Ensikäynti"). It checks whether the longer first visit fits the cleaner's day, explains every check, and suggests alternatives when it does not fit. The UI is in Finnish only, all data is fictional, and there is no login.

## Motivation and research

While researching Kotova's public website, its services, job pages and FAQ, two statements stood out:

- The [FAQ](https://kotova.fi/usein-kysyttya/) says a first cleaning typically takes 50% longer than a regular one.
- The [Työpaikat page](https://kotova.fi/tyopaikat/) says a cleaner has on average two sites a day, with a 30-minute lunch break reserved between them.

I considered two scheduling problems: first-visit booking and sick-leave replacement. I chose first visits because the problem is narrow, comes directly from published facts, and produces a scheduling engine that sick-leave cover could reuse later.

A first visit booked with the regular duration, or without room for travel and lunch, puts the next customer's visit at risk. Catching the conflict before booking, and offering times that do fit, prevents late arrivals and rescheduling. This demo shows how I would approach that problem. It uses only public information and claims nothing about Kotova's internal systems or data.

## What the demo does

1. **Duration.** The supervisor picks a new customer, a cleaner, a day and a start time. The first visit's duration is the regular duration plus an editable extra percentage (default 50%).
2. **Checks.** "Tarkista" runs four checks: working hours, overlap, travel and lunch. Each is shown with ✓/✗ and a short Finnish explanation (rules below). All four always run, so every reason is shown at once.
3. **Suggestions.** If the time does not fit, the app offers alternatives that pass every check:
   - other times for the same cleaner that day
   - the same time with another cleaner
   - the same cleaner on one of the next five weekdays
   
   Selecting one fills in the form and re-runs the check.
4. **Booking.** "Varaa" is enabled only after a passing check. The server re-runs every check before saving the booking to PostgreSQL. A customer gets only one first visit.
5. **Timeline.** A day timeline (one column per cleaner) shows checked times and booked first visits:

   | Block | Meaning |
   |---|---|
   | Red "Ei sovi" | A checked time that does not fit |
   | Yellow "Ehdotus" | A checked time that fits |
   | Green "Varattu" | A booked first visit |

6. **Demo data.** "Palauta demotiedot" restores the sample data and removes all bookings. The sample visits cover the weekdays of the current and the next week in Helsinki. They are refreshed on the first request of each new Helsinki day, and the refresh never deletes a booking.

## Worked example

This day is always in the sample data, on the first weekday from today, so it is on screen when the demo opens.

- **Customer:** "Uusi Asiakas Lumi" has a regular duration of 2 h, so the first visit takes **3 h**.
- **Cleaner:** "Aino Esimerkki" already has a visit at **12:15** in the same area. Travel within one area takes 15 min.

| Requested time | Gap before 12:15 | Travel | Left for lunch | Result |
|---|---|---|---|---|
| 09:00–12:00 | 15 min | 15 min | 0 min | Does not fit (lunch) |
| 08:30–11:30 | 45 min | 15 min | 30 min | Fits |

**In the UI:**

1. Checking 9.00 shows the failed lunch check, a red "Ei sovi" block, and 8.30 as the first suggestion.
2. Clicking 8.30 fills in the form and re-checks it, showing a yellow "Ehdotus" block.
3. "Varaa" saves the visit. A green "Varattu" block appears, and the customer leaves the new-customer list.

**Through the API directly:**

- `POST /api/bookings` returns **409** at 09:00 and **201** at 08:30.
- Any later first-visit booking for the same customer returns **409**.

These cases are covered by unit, API and end-to-end tests.

## Technology and architecture

| Area | Choice |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript (strict), Node.js 22 |
| Styling and text | CSS Modules plus one global stylesheet; all Finnish UI text in `src/i18n/fi.ts` |
| Validation | Zod 4 on all API input (invalid input → `400`) |
| Data | PostgreSQL 16 on Neon, Drizzle ORM with the `pg` driver, committed SQL migrations |
| Tests | Vitest (unit and database tests), Playwright (end-to-end and API tests) |
| CI/CD | GitHub Actions, deploying to Vercel |

### Key decisions

- **Separate, pure scheduling engine.**
  - `src/lib/scheduling/` contains pure functions with no database, network access or clock, so every rule is unit tested in isolation.
  - The engine returns message keys and parameters; the UI turns them into Finnish sentences.
  - API routes stay thin: they validate input, load data through `src/data/store.ts`, call the engine and return JSON.
- **Server-side rechecks.** `POST /api/bookings` never trusts the client. It re-runs every check inside the same transaction that saves the booking.
- **Persistent storage.** Serverless instances do not share memory, so bookings live in PostgreSQL.
- **Advisory transaction lock.** Every booking, reset and sample-data refresh runs in one transaction that first takes `pg_advisory_xact_lock`.
  - Check-and-save operations therefore run one at a time, across all server instances.
  - Overlapping visits are prevented by this serialization, **not** by a database overlap constraint.
  - The lock is transaction-scoped and released automatically on commit or rollback. That works with Neon's pooled connections, which do not keep session-level state between transactions.
- **Partial unique index.** `visits_one_first_visit_per_customer` (unique `customer_id` where `kind = 'first'`) makes the database itself reject a second first visit for a customer.
- **Helsinki time.** A visit is stored as a calendar date plus minutes from midnight in Helsinki local time, so times of day need no time-zone arithmetic. "Today" is computed in the `Europe/Helsinki` time zone, because Vercel and CI run in UTC.
- **Separate environments.** Development, test and production use separate databases (`kotova_dev`, `kotova_test`, `kotova_prod`). Each process sets `DATABASE_TARGET` explicitly; the target is never inferred from `NODE_ENV`.
- **Database safety guard.** `src/db/safety.ts` runs before any connection, migration, seed, reset or test run:
  - The database name must match the target.
  - Test URLs must point to localhost.
  - Seeding production requires `--allow-production`.
  - Error messages never print a URL.
- **Quality gates.** Production deploys only after lint, type checks, unit, database and end-to-end tests pass in CI.

## Business rules and assumptions

| Rule | Implementation | Default |
|---|---|---|
| First-visit duration | Regular duration × (1 + extra %), always rounded **up** to 15 min (also at 0%, e.g. 100 → 105 min) | +50%, editable per booking |
| Working hours | Weekdays only; start at or after 08:00, end by 17:00 | Mon–Fri 08:00–17:00 |
| Overlap | The new visit shares no time with the cleaner's existing visits | n/a |
| Travel | Each gap next to the new visit covers the travel time between the two areas (same in both directions) | Area table; 15 min fallback, also within one area |
| Lunch | With 2+ visits that day, at least one gap between visits leaves the lunch time after travel | 30 min |
| Same-cleaner suggestions | 15-min steps, closest to the requested time first (earlier wins a tie); at most 3 | n/a |
| Other-cleaner suggestions | Ranked by total added travel, then fewest visits that day, then name | n/a |
| Other-day suggestions | Next 5 weekdays: the requested time if it fits, otherwise the earliest time that fits | n/a |

**Simplifications:**

- Travel from home is not counted.
- Lunch is required only between visits.
- The existing schedule is assumed to be valid.
- Added travel counts only travel between actual visits: with no visits that day, it is 0.

**Researched facts vs. demo assumptions:**

- **From Kotova's public pages:** first cleanings typically take 50% longer; on average two sites a day with a 30-minute lunch between them.
- **Demo assumptions:** the working hours, the areas and travel times, the 15-minute fallback and steps, the editable percentage, the ranking order, and all names and schedules.

## AI-assisted development

This project was developed through a structured AI-assisted development workflow.

- **ChatGPT** assisted with research, interpreting the assignment, evaluating ideas, planning, architecture, business rules, implementation prompts, troubleshooting and review.
- **Claude Code** assisted with repository inspection, implementation, automated tests, debugging, technical verification and documentation.
- **I (the developer):**
  - selected the project direction
  - made and approved the business and technical decisions
  - directed development step by step
  - reviewed changes and performed manual verification
  - managed Git commits and pushes
  - configured the database and deployment environments with AI guidance

`PLAN.md` (design and build steps) and `CLAUDE.md` (working rules for Claude Code) were developed and maintained through this AI-assisted workflow. Claude Code generated much of the implementation and automated test code under my direction, following the agreed project plan, iterative reviews and verification.

## Known limitations

- **Fictional data.** All data is made up. Travel times come from a table of four fictional areas, not from addresses or a maps service.
- **Simplified rules.** Lunch and travel rules are simplified (see above), and every cleaner has the same working hours.
- **Sample-data refresh:**
  - A cleaner-day with a booking keeps its older sample visits.
  - The new-customer list refills only on reset.
  - A booked worked-example customer stays unavailable until reset.
- **Shared demo.** There is no authentication or roles. Everyone shares one demo database, and anyone with the link can book, or reset (which removes all bookings).
- **No overlap constraint.** Overlaps are prevented by serialized writes through the app, not by a database constraint.

## Possible future improvements

These are possible extensions only, not implemented features or commitments.

- **Suggestions layout:** reduce the excessive vertical whitespace between the day schedule and the suggestions, and arrange the suggestions more compactly.
- **Sick-leave replacement:** reuse the scheduling engine to find suitable replacement cleaners.
- **Real travel times:** use actual addresses, routes and travel estimates.
- **Authentication and authorization:** user accounts and role-based permissions.
- **Customer preferences:** preferred appointment dates and times.
- **Multiple cleaners:** visits that need more than one cleaner.
- **Advanced scheduling rules:** per-cleaner working hours, and more flexible lunch and travel rules, including travel from home.
- **Production data management:** replace the fictional data and the shared reset with proper operational data handling.
- **Docker Compose:** a Compose file for the local development database.

---

## Running locally

> The local Docker setup below has not been executed or verified. The commands follow the repository's scripts and database safety rules; CI uses the same `postgres:16` image.

### Prerequisites

- Node.js 22 (see `.nvmrc`; with nvm, run `nvm use`) and npm
- Docker

### 1. Clone and install

```bash
git clone https://github.com/mwaliullah-dev/kotova-first-visit-demo.git
cd kotova-first-visit-demo
npm ci
```

### 2. Start PostgreSQL 16 with a development and a test database

The container is reachable from this machine only. Choose your own local password (letters and digits keep the URL simple).

```bash
docker run --name kotova-postgres -d -p 127.0.0.1:5432:5432 \
  -e POSTGRES_PASSWORD=localpassword \
  -e POSTGRES_DB=kotova_test \
  postgres:16

# Repeat until it reports "accepting connections":
docker exec kotova-postgres pg_isready -U postgres

docker exec kotova-postgres createdb -U postgres kotova_dev
```

### 3. Configure environment variables

`.env.example` documents the variables. Create these two files (Git ignores them). The safety guard requires each database name to match its target, and test URLs to point to localhost.

`.env.local` (development; used by `npm run dev` and the `development` target):

```bash
DATABASE_TARGET=development
DATABASE_URL=postgres://postgres:localpassword@localhost:5432/kotova_dev
DATABASE_URL_UNPOOLED=postgres://postgres:localpassword@localhost:5432/kotova_dev
```

`.env.test.local` (automated tests; the test scripts set `DATABASE_TARGET=test` themselves):

```bash
DATABASE_URL=postgres://postgres:localpassword@localhost:5432/kotova_test
DATABASE_URL_UNPOOLED=postgres://postgres:localpassword@localhost:5432/kotova_test
```

What the two URLs are for:

- `DATABASE_URL` is used by the app.
- `DATABASE_URL_UNPOOLED` is used by migrations and the seed script.
- Locally both point to the same database. On Neon, the first is the pooled URL and the second the direct URL.

### 4. Migrate and seed the development database, then start the app

```bash
DATABASE_TARGET=development npm run db:migrate
DATABASE_TARGET=development npm run db:seed    # replaces all data in kotova_dev with the sample data
npm run dev                                    # http://localhost:3000
```

`db:migrate` and `db:seed` always require an explicit `DATABASE_TARGET`. Use only `development` or `test` locally.

`npm run db:generate` (only after a schema change) writes a new SQL migration. It does not connect to a database, but its configuration checks the test URLs, so it needs `.env.test.local`.

## Testing

One-time preparation for the test database and the Playwright browser:

```bash
DATABASE_TARGET=test npm run db:migrate
DATABASE_TARGET=test npm run db:seed
npx playwright install chromium   # the only browser project; on Linux add --with-deps, as CI does
```

| Command | What it verifies |
|---|---|
| `npm run lint && npm run typecheck` | ESLint and strict TypeScript |
| `npm test` | **Unit tests (Vitest, no database):** each scheduling rule passing and failing, the worked example, suggestions and ranking, duration rounding, "today" in Helsinki, that every sample day passes all checks, the database safety guard, and the timeline layout |
| `npm run test:db` | **Database integration tests** on `kotova_test`: store reads and writes, concurrent bookings for the same customer or slot, the booking lock (waiting and rollback), the one-first-visit index, reset, and the daily sample-data refresh keeping bookings |
| `npm run build && npm run test:e2e` | **Playwright** against a production build on port 3100 |

The Playwright tests come in two groups:

- **API tests:** 409 at 09:00, 201 at 08:30, 409 for a second first visit, 400 for invalid input, and that reset restores the sample visits exactly.
- **UI tests:** the worked example by clicking, reset, and concurrency behavior. A repeated "Varaa" click sends one booking, controls are disabled while saving or resetting, and the UI recovers after errors.

**Test isolation:**

- Database tests and Playwright refuse to run unless `DATABASE_TARGET=test` and both URLs point to the local `kotova_test`.
- Playwright always starts its own server (`reuseExistingServer: false`) with these settings, so it never uses the development database.
- Unit tests and the build need no database.

## API

| Endpoint | Purpose |
|---|---|
| `GET /api/schedule?date=YYYY-MM-DD` | Cleaners, visits, their customers and the rule settings for one day |
| `GET /api/customers?new=true` | New customers who still need a first visit |
| `POST /api/bookings/check` | Duration, checks, feasibility and suggestions; saves nothing |
| `POST /api/bookings` | Re-checks and saves: `201`, or `409` if it does not fit or the customer already has a first visit |
| `POST /api/demo/reset` | Restores the sample data and removes all bookings |

## CI/CD and deployment

The workflow is `.github/workflows/ci.yml`.

**`test` job** (every push and pull request). It starts a throwaway `postgres:16` service container for that job only, then runs:

1. `npm ci`
2. lint, typecheck, unit tests and build
3. `db:migrate` and `db:seed` on the service database (`DATABASE_TARGET=test`)
4. `test:db`
5. `npx playwright install --with-deps chromium`, then `test:e2e` (the HTML report is uploaded on failure)

**`deploy` job:**

- Runs only for a **push to `main`**, and only after `test` passes (`needs: test`). Pull requests and other branches never deploy.
- Deployments are serialized by a `concurrency` group that never cancels a running deployment.
- Immediately before deploying, the job checks that its commit is still `main`'s latest commit, and skips otherwise. An older run therefore never replaces a newer deployment.
- It deploys with the pinned Vercel CLI (`npx vercel@68.5.0 deploy --prod`). The app is built on Vercel, using Vercel's production environment variables.
- GitHub repository secrets: `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`.

**Vercel settings:**

- `vercel.json` disables Vercel's own Git deployments (`git.deploymentEnabled: false`), so CI is the only route to production.
- Functions run in `fra1`, near the Frankfurt database.
- Node.js 22 is pinned through `engines` in `package.json`.

**Database environments:**

| Environment | Database | Credentials |
|---|---|---|
| Development | `kotova_dev` (Neon or local) | `.env.local` |
| Test | `kotova_test` (local Docker or the CI service) | `.env.test.local`, or a throwaway password in the CI workflow |
| Production | `kotova_prod` (Neon, AWS Frankfurt) | Vercel only; never in GitHub Actions or a local file |

**Production database.**

- Deployments **never** migrate, seed or reset production.
- The production database was set up once by the maintainer, by hand from a shell: `DATABASE_TARGET=production npm run db:migrate`, then a single seed with `DATABASE_TARGET=production npm run db:seed -- --allow-production`.
- Seeding is **destructive**: it replaces all data, including bookings. It is not part of deployment or local setup, and reviewers should not run any production database command.

## Project structure

```
.
├── .github/workflows/ci.yml   # CI checks and the production deploy job
├── drizzle/                   # generated SQL migrations (committed)
├── e2e/                       # Playwright tests
│   ├── api.spec.ts            #   API status codes and reset
│   └── booking.spec.ts        #   UI flow and concurrency behavior
├── scripts/db-seed.ts         # npm run db:seed
├── src/
│   ├── app/                   # Next.js App Router: page, layout, global CSS
│   │   └── api/               # schedule, customers, bookings, bookings/check, demo/reset
│   ├── components/            # React UI, CSS Modules, timeline layout helpers
│   ├── data/                  # sample data and the store (the routes' only data access)
│   ├── db/                    # schema, pool, seeding, env loading, safety guard, test setup
│   ├── i18n/fi.ts             # all Finnish UI text
│   └── lib/
│       ├── api/               # Zod schemas and the store-to-engine glue
│       └── scheduling/        # pure scheduling engine and its unit tests
├── .env.example               # environment variables (placeholders only)
├── drizzle.config.ts
├── playwright.config.ts
├── vitest.config.mts          # unit tests
├── vitest.db.config.mts       # database integration tests
├── vercel.json
├── package.json
├── CLAUDE.md                  # working rules for Claude Code
├── PLAN.md                    # design and build steps
└── README.md
```
