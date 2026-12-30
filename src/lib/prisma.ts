import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import {
  DATABASE_URL,
  DATABASE_URL_AI_RO,
  DATABASE_URL_AI_RW,
  DATABASE_URL_POOLED,
  DB_POOL_MAX,
} from '@/lib/env/_server'
import { createTenantClient, routeByScope } from '@/src/lib/ai/tenant-client'
import { crmTimelineCapture } from '@/src/lib/crm-timeline/capture'
import { resolvePoolMax, resolveRuntimeDatabaseUrl } from '@/src/lib/db-pool'
import { readOnlyGuard } from '@/src/lib/db-scope'

export function createPrismaClient(
  connectionString: string,
  opts?: { max?: number },
): PrismaClient {
  const adapter = new PrismaPg({
    connectionString,
    max: opts?.max ?? 5,
  })

  return new PrismaClient({ adapter })
}

// Through PgBouncer when DATABASE_URL_POOLED is set (ADR 0038). Migrations
// (prisma.config.ts) and pg_dump/pg_restore keep the direct DATABASE_URL.
// The default client also records the CRM history timeline (field-level
// before/after, list and opt-out removals) through a query extension; typed as
// PrismaClient so no caller changes. Module databases created by
// `createPrismaClient` elsewhere (external Postgres) do not carry it.
// Last, the guard that refuses writes inside an AI read tool (ADR 0097).
const main = createPrismaClient(
  resolveRuntimeDatabaseUrl(DATABASE_URL, DATABASE_URL_POOLED),
  { max: resolvePoolMax(DB_POOL_MAX) },
)
  .$extends(crmTimelineCapture)
  .$extends(readOnlyGuard) as unknown as PrismaClient

// With their own logins configured, what the tools of the AI look up and write
// goes through them, isolated by workspace in the database itself (ADRs 0099
// and 0103). With only the login that writes, the lookups use it too.
//
// Each one is created by the first tool that needs it: a client holds about
// 100 MB, for the map of every table, and most processes never run a tool.
const login = (url: string | undefined) => {
  if (!url) return undefined
  let client: PrismaClient | undefined
  return () => {
    client ??= createTenantClient(url, 5)
    return client
  }
}
const write = login(DATABASE_URL_AI_RW)

export const prisma =
  DATABASE_URL_AI_RO || DATABASE_URL_AI_RW
    ? routeByScope(main, {
        read: login(DATABASE_URL_AI_RO) ?? write,
        write,
      })
    : main
