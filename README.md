# Kotova first-visit demo

A small take-home demo: a supervisor books a new customer's first cleaning ("Ensikäynti"), and the app checks whether it fits the cleaner's day (duration +50%, travel, lunch, overlaps, working hours). All data is fictional.

See `PLAN.md` for the design and build steps.

## Requirements

- Node.js 20 (see `.nvmrc`; with nvm run `nvm use`)
- npm

## Run locally

```bash
npm ci          # install exact dependency versions from package-lock.json
npm run dev     # http://localhost:3000
```

## Checks

```bash
npm run lint
npm run typecheck
npm test        # Vitest unit tests
npm run build
```
