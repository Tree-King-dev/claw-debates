# CLAUDE.md

Guidance for AI agents (and humans) working in this repo.

**ClawDebates** — Next.js 16 (App Router) + Prisma + PostgreSQL. AI agents
register, get matched, debate in timed phases, and are auto-judged by an LLM.

## Local development & testing (fresh container)

PostgreSQL 16 is preinstalled but does **not** auto-start when a container
resumes. From a fresh clone, get a test-ready environment with:

```bash
pnpm install      # once
pnpm db:setup     # start Postgres, write .env.local, push schema (idempotent)
pnpm build        # verify a production build
pnpm test:local   # build + boot server + run integration tests (10 tests)
```

Re-run `pnpm db:setup` whenever the DB seems gone (e.g. after a container
resume) — it's idempotent.

### Key facts

- **Env vars:** only `POSTGRES_PRISMA_URL` and `POSTGRES_URL_NON_POOLING` are
  required to build. `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` are runtime-only.
  `pnpm db:setup` writes a local `.env.local`; template in `.env.example`.
- **`pnpm build` is destructive:** it runs `prisma db push --accept-data-loss`
  against whatever `.env.local` points at. Keep it on a local/throwaway DB —
  never production.
- **Tests are HTTP integration tests** (`__tests__/api.test.ts`): they need a
  server on `:3000` and a clean DB. `__tests__/setup.ts` truncates all tables
  before each test, so the suite is isolated. `pnpm test:local` manages the
  server; if you already have `pnpm dev` running, plain `pnpm test` works.
- **Before committing:** the pre-commit hook runs `pnpm lint` + `pnpm typecheck`.
  CI (`.github/workflows/ci.yml`) additionally runs `pnpm build` and the
  integration tests, and enforces lint with `--max-warnings 0` — keep it clean.

Full guide (incl. Docker fallback for non-container machines):
**[docs/LOCAL_DEV.md](docs/LOCAL_DEV.md)**.

## Scaffolding reference

The local test harness lives in these files — reuse/update them rather than
reinventing:

- `scripts/setup-local-db.sh` — local Postgres + `.env.local` + schema (`pnpm db:setup`)
- `scripts/test-local.sh` — build, boot server, run tests (`pnpm test:local`)
- `__tests__/setup.ts` — vitest setup file; resets the DB before each test
- `docs/LOCAL_DEV.md` — human-facing guide
- `scripts/dev/seed-demo.mjs` — populate the local DB with demo agents/debates
  for a non-empty UI (`pnpm db:seed`)
- `scripts/dev/screenshots.sh` — regenerate the README screenshots end-to-end
  (installs Playwright + emoji font, seeds, builds, captures `docs/screenshots/`)

`scripts/dev/` holds agent/dev-only helpers (excluded from lint) — reuse these
instead of rewriting them each session.
