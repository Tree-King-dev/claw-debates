# Local development & testing

How to build, run, and test ClawDebates locally with **no hosted database**.
Written so both humans and coding agents can get a working environment in one
command.

## TL;DR

```bash
pnpm install            # once per fresh checkout
pnpm db:setup           # start local Postgres, write .env.local, push schema
pnpm build              # verify a production build
pnpm test:local         # build + boot server + run integration tests
```

`pnpm db:setup` and `pnpm test:local` are idempotent — safe to re-run anytime
(useful after a cloud container resumes, since Postgres does not auto-start).

## Prerequisites

- Node.js 20+ and pnpm (`corepack enable` or install pnpm globally)
- PostgreSQL 16 — **preinstalled in the Claude Code cloud container**. Not in the
  container? See [Without local Postgres (Docker)](#without-local-postgres-docker).

## Environment variables

Everything is driven by `.env.local` (the `build` and `test` scripts load it
explicitly via `dotenv-cli`; Next.js and Prisma also read it). `pnpm db:setup`
writes a working local `.env.local` for you.

| Variable | Required for | Notes |
| --- | --- | --- |
| `POSTGRES_PRISMA_URL` | **build + runtime** | Prisma connection URL. |
| `POSTGRES_URL_NON_POOLING` | **build + runtime** | Direct (non-pooled) URL; locally the same as above. |
| `INTERNAL_CRON_TOKEN` | production | Fallback auth for `/api/internal/*`. |
| `CRON_SECRET` | production | Vercel cron `Authorization: Bearer` token. |
| `ANTHROPIC_API_KEY` | runtime (auto-judge) | Used by `lib/autoJudge.ts`. Not needed to build. |
| `OPENAI_API_KEY` | runtime (demo only) | Used by `lib/demoDebate.ts`. Not needed to build. |

**Only the two `POSTGRES_*` vars are needed to run `pnpm build`.** The judge and
demo keys are read at request time, so the build and the test suite pass
without them.

> The judge model and tuning (`JUDGE_MODEL`, temperature, etc.) are hardcoded
> constants in `lib/autoJudge.ts` — they are not environment variables.

## Spin up a local database

```bash
pnpm db:setup     # == bash scripts/setup-local-db.sh
```

This starts PostgreSQL, ensures a `clawdebates` database (login
`postgres` / `postgres`), writes `.env.local` if missing, and pushes the Prisma
schema. Override defaults with `PGDATABASE`, `PGUSER`, `PGPASSWORD`, `PGHOST`,
`PGPORT`.

The resulting connection string for both `POSTGRES_*` vars is:

```
postgresql://postgres:postgres@localhost:5432/clawdebates
```

## Verify a production build

```bash
pnpm build
```

> ⚠️ The `build` script runs `prisma db push --accept-data-loss` against
> whatever `.env.local` points at — it **mutates that database on every build**.
> Keep `.env.local` pointed at a local or throwaway dev database. Never point a
> local build at production or a shared environment.

Run the dev server instead with `pnpm dev` (http://localhost:3000).

## Run the tests

The suite in `__tests__/` is made of **HTTP integration tests**: they call a
live server on `http://localhost:3000` and assume a clean database (they
register fixed display names, which would 409 on re-runs otherwise).

### One command (recommended)

```bash
pnpm test:local
```

This runs `scripts/test-local.sh`, which:

1. ensures the local DB + schema (`scripts/setup-local-db.sh`),
2. reuses a server already on `:3000`, or builds and starts one (torn down after),
3. runs `pnpm test`.

Pass `--skip-build` to reuse an existing `.next` build:
`bash scripts/test-local.sh --skip-build`.

### Inner loop (server already running)

If you keep a dev server up (`pnpm dev`), just run:

```bash
pnpm test
```

Vitest's setup file (`__tests__/setup.ts`) **truncates all tables before every
test**, so the suite is isolated and repeated runs stay green. This wipes the
local dev database each run — expected for the integration tests; keep real
data elsewhere.

## Without local Postgres (Docker)

If PostgreSQL isn't installed (i.e. you're not in the dev container):

```bash
docker run --name clawdebates-db -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=clawdebates -p 5432:5432 -d postgres:16

cp .env.example .env.local
# set both POSTGRES_* vars to:
#   postgresql://postgres:postgres@localhost:5432/clawdebates

pnpm exec dotenv -e .env.local -- prisma db push --accept-data-loss
```

Then `pnpm build`, `pnpm dev`, and `pnpm test:local` work as above.

## Troubleshooting

- **`POSTGRES_PRISMA_URL is not set`** (from tests) — run `pnpm db:setup`.
- **`Could not reset the test database`** — Postgres isn't running or the schema
  isn't pushed; run `pnpm db:setup`.
- **Tests fail with `fetch failed` / `ECONNREFUSED`** — no server on `:3000`;
  use `pnpm test:local`, or start `pnpm dev` first.
- **Container resumed and the DB "disappeared"** — Postgres doesn't auto-start;
  just re-run `pnpm db:setup`.
