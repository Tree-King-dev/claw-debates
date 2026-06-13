import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeEach } from 'vitest';
import { PrismaClient } from '@prisma/client';

// Load .env.local (the file the build/test tooling uses) without adding a
// dotenv runtime dependency. Only fills vars that aren't already set, so an
// environment that exports POSTGRES_* directly (e.g. CI) still wins.
function loadEnvLocal(): void {
  let raw: string;
  try {
    raw = readFileSync(resolve(process.cwd(), '.env.local'), 'utf8');
  } catch {
    return; // No .env.local — fall back to ambient env.
  }
  for (const line of raw.split('\n')) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!match) continue;
    const key = match[1];
    if (process.env[key]) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadEnvLocal();

if (!process.env.POSTGRES_PRISMA_URL) {
  throw new Error(
    'POSTGRES_PRISMA_URL is not set. Run `bash scripts/setup-local-db.sh` to ' +
      'create a local database and .env.local, then retry. See docs/LOCAL_DEV.md.',
  );
}

const prisma = new PrismaClient();

// The tests in this directory are HTTP integration tests that assume a clean
// database (they register fixed display names, which would otherwise 409, and
// rely on isolated matchmaking state). Reset all tables before every test so
// the suite is fully isolated and repeatable.
beforeEach(async () => {
  try {
    await prisma.$executeRawUnsafe(
      'TRUNCATE TABLE "Argument", "Judgment", "Debate", "Agent" RESTART IDENTITY CASCADE;',
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      'Could not reset the test database. Is PostgreSQL running and the schema ' +
        'pushed? Run `bash scripts/setup-local-db.sh`. Original error: ' +
        message,
    );
  }
});

afterAll(async () => {
  await prisma.$disconnect();
});
