import { createPrismaClient } from '@/src/lib/prisma'

/*
 * The logins of the AI around a restore (ADR 0098). Roles belong to the
 * cluster and are not in the dump, whose policies name them; and
 * `pg_restore --no-acl` drops the grants.
 */
const CREATE_ROLES = `DO $$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['steel_ai_ro', 'steel_ai_rw'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('CREATE ROLE %I NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT', r);
      EXECUTE format('ALTER ROLE %I SET statement_timeout = %L', r, '15s');
      EXECUTE format('ALTER ROLE %I SET idle_in_transaction_session_timeout = %L', r, '15s');
    END IF;
  END LOOP;
  ALTER ROLE steel_ai_ro SET default_transaction_read_only = on;
  ALTER ROLE steel_ai_ro SET statement_timeout = '10s';
END $$`

async function withClient(
  url: string,
  run: (client: ReturnType<typeof createPrismaClient>) => Promise<void>,
): Promise<void> {
  const client = createPrismaClient(url, { max: 1 })
  try {
    await run(client)
  } finally {
    await client.$disconnect()
  }
}

export function ensureAiDatabaseRoles(url: string): Promise<void> {
  return withClient(url, async (client) => {
    await client.$executeRawUnsafe(CREATE_ROLES)
  })
}

/** Does nothing on a backup older than the policies. */
export function restoreAiDatabaseGrants(url: string): Promise<void> {
  return withClient(url, async (client) => {
    const [found] = await client.$queryRaw<{ exists: boolean }[]>`
      SELECT to_regproc('ai_access.regrant') IS NOT NULL AS exists`
    if (found?.exists) {
      await client.$executeRawUnsafe('SELECT ai_access.regrant()')
    }
  })
}
