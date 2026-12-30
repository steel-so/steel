import type { PrismaClient } from '@prisma/client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { seedCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { seedMembership } from '@/src/__tests__/factories/membership.factory'
import { seedSteelAgent } from '@/src/__tests__/factories/steel-agent.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { createPrismaClient, prisma } from '@/src/lib/prisma'

/*
 * What the logins of the AI may see (ADR 0098), over the real database and
 * connected as those logins: the user of the tests is a superuser, which RLS
 * does not apply to.
 */
const ROLES = ['steel_ai_ro', 'steel_ai_rw'] as const
const PASSWORD = 'test-only'
const clients = {} as Record<(typeof ROLES)[number], PrismaClient>

beforeAll(async () => {
  for (const role of ROLES) {
    await prisma.$executeRawUnsafe(
      `ALTER ROLE ${role} LOGIN PASSWORD '${PASSWORD}'`,
    )
    const url = new URL(process.env.DATABASE_URL as string)
    url.username = role
    url.password = PASSWORD
    // One connection, so the workspace set below stays with the query.
    clients[role] = createPrismaClient(url.toString(), { max: 1 })
  }
})

afterAll(async () => {
  for (const role of ROLES) await clients[role]?.$disconnect()
})

async function as<T>(
  role: (typeof ROLES)[number],
  workspaceId: string,
  sql: string,
): Promise<T[]> {
  const client = clients[role]
  await client.$queryRaw`SELECT set_config('app.workspace_id', ${workspaceId}, false)`
  return client.$queryRawUnsafe<T[]>(sql)
}

/** Tables nobody classified, or whose policy does not match their class. */
const CATALOG_PROBLEMS = `
  WITH found AS (
    SELECT c.oid, c.oid::regclass::text AS name, c.relrowsecurity,
      EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid
              AND a.attname = 'workspace_id' AND NOT a.attisdropped) AS tenant,
      (SELECT pg_get_expr(p.polqual, p.polrelid) FROM pg_policy p
       WHERE p.polrelid = c.oid AND p.polname = 'ai_tenant') AS condition,
      (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid AND p.polpermissive) AS policies
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p') AND n.nspname IN ('public', 'ai_vector')
  )
  SELECT f.name FROM found f LEFT JOIN ai_access.tables t USING (name)
  WHERE t.rule IS NULL
    OR (t.rule = 'share' AND f.tenant)
    OR (t.rule = 'allow' AND (NOT f.relrowsecurity OR f.policies <> 1 OR f.condition IS NULL))
    OR (t.rule = 'allow' AND f.tenant AND f.condition NOT LIKE '(workspace_id = ( SELECT ai_access.workspace_id()%')
  ORDER BY 1`

describe('database access of the AI', () => {
  it('should have a class and a policy for every table', async () => {
    expect(await prisma.$queryRawUnsafe(CATALOG_PROBLEMS)).toEqual([])
  })

  it('should notice a new table nobody classified', async () => {
    const seen = await prisma
      .$transaction(async (tx) => {
        await tx.$executeRawUnsafe(
          'CREATE TABLE brand_new (id text PRIMARY KEY, workspace_id text)',
        )
        const rows = await tx.$queryRawUnsafe(CATALOG_PROBLEMS)
        throw Object.assign(new Error('rollback'), { rows })
      })
      .catch((error: { rows: unknown }) => error.rows)
    expect(seen).toEqual([{ name: 'brand_new' }])
  })

  it('should give the logins no power beyond their tables', async () => {
    expect(
      await prisma.$queryRawUnsafe(
        `SELECT rolname FROM pg_roles WHERE rolname LIKE 'steel_ai_%'
         AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)`,
      ),
    ).toEqual([])
    const wrong = await prisma.$queryRawUnsafe(`
      SELECT t.name, r.role FROM ai_access.tables t
      CROSS JOIN unnest(ARRAY['steel_ai_ro', 'steel_ai_rw']) AS r(role)
      WHERE has_table_privilege(r.role, t.name, 'TRUNCATE')
        OR has_table_privilege(r.role, t.name, 'SELECT')
          <> (t.rule <> 'deny' AND t.hidden IS NULL)
        OR EXISTS (
          SELECT 1 FROM pg_attribute a
          WHERE a.attrelid = t.name::regclass AND a.attnum > 0 AND NOT a.attisdropped
            AND has_column_privilege(r.role, a.attrelid, a.attnum, 'SELECT')
              <> (t.rule <> 'deny' AND a.attname <> ALL (coalesce(t.hidden, '{}'))))
        OR EXISTS (
          SELECT 1 FROM unnest(ARRAY['INSERT', 'UPDATE', 'DELETE']) AS op
          WHERE has_table_privilege(r.role, t.name, op) <> (
            r.role = 'steel_ai_rw'
            AND op = ANY (string_to_array(
              regexp_replace(coalesce(t.writes, ''), ' \\(.*\\)', ''), ', '))
            AND t.writes NOT LIKE '%' || op || ' (%'))`)
    expect(wrong).toEqual([])
    // Who may enter, what they may do and the keys are never the AI's to write.
    const [{ sensitive }] = await prisma.$queryRawUnsafe<
      { sensitive: bigint }[]
    >(`SELECT count(*) AS sensitive FROM ai_access.tables
       WHERE writes IS NOT NULL AND (rule <> 'allow' OR name IN
         ('users', 'workspaces', 'memberships', 'whatsapp_connections'))`)
    expect(Number(sensitive)).toBe(0)
    for (const table of ['accounts', 'sessions', 'api_tokens', 'two_factors']) {
      await expect(
        as('steel_ai_rw', 'any', `SELECT 1 FROM ${table}`),
      ).rejects.toThrow(/permission denied/)
    }
  })

  it('should keep every credential from the logins', async () => {
    const readable = await prisma.$queryRawUnsafe<{ name: string }[]>(`
      SELECT a.attrelid::regclass || '.' || a.attname AS name
      FROM ai_access.tables t
      JOIN pg_attribute a ON a.attrelid = t.name::regclass
        AND a.attnum > 0 AND NOT a.attisdropped
      WHERE has_column_privilege('steel_ai_ro', a.attrelid, a.attnum, 'SELECT')
        AND a.attname ~ '(secret|token|passw|credential|api_?key|encrypted|private|_enc$)'
        AND a.attname !~ 'tokens'
      ORDER BY 1`)
    // Hide a new one with ai_access.hide, unless it is one of these: the
    // address of a page meant to be shared, or not a credential.
    expect(readable.map((row) => row.name)).toEqual([
      'crm_forms.public_token',
      'crm_proposals.share_token',
      'crm_social_connections.token_expires_at',
      'documents.public_token',
      'site_views.form_token',
      'sites.legacy_landing_share_token',
      'steel_agent_runs.lease_token',
      'whatsapp_ai_campaigns.run_token',
      'wiki_pages.public_token',
    ])
  })

  it('should let the routine of an agent change, not who answers for it', async () => {
    const [owner, other] = await Promise.all([seedUser(), seedUser()])
    const workspace = await seedWorkspace()
    const agent = await seedSteelAgent({
      workspaceId: workspace.id,
      ownerId: owner.id,
    })
    await prisma.steelAgent.update({
      where: { id: agent.id },
      data: { ownerAcceptedAt: null },
    })
    const set = (change: string) =>
      as('steel_ai_rw', workspace.id, `UPDATE steel_agents SET ${change}`)
    await set(`cron = '0 9 * * 1', owner_accepted_at = NULL`)
    for (const change of [
      `owner_id = '${other.id}'`,
      `instructions = 'x'`,
      'owner_accepted_at = now()',
    ]) {
      await expect(set(change)).rejects.toThrow(
        /permission denied|cannot accept/,
      )
    }
    const after = await prisma.steelAgent.findUniqueOrThrow({
      where: { id: agent.id },
    })
    expect(after).toMatchObject({
      cron: '0 9 * * 1',
      ownerId: owner.id,
      ownerAcceptedAt: null,
    })
  })

  it('should show one workspace only, and nothing without one', async () => {
    const [ana, bia, left] = await Promise.all([
      seedUser(),
      seedUser(),
      seedUser(),
    ])
    const [a, b] = await Promise.all([seedWorkspace(), seedWorkspace()])
    await seedMembership({ userId: ana.id, workspaceId: a.id })
    await seedMembership({ userId: bia.id, workspaceId: b.id })
    const gone = await seedMembership({ userId: left.id, workspaceId: a.id })
    await prisma.membership.delete({ where: { id: gone.id } })
    const mine = await seedCrmLead(a.id, left.id)
    await seedCrmLead(b.id, bia.id)
    const [agentA, agentB] = await Promise.all([
      seedSteelAgent({ workspaceId: a.id, ownerId: ana.id }),
      seedSteelAgent({ workspaceId: b.id, ownerId: bia.id }),
    ])
    for (const agent of [agentA, agentB]) {
      await prisma.steelAgentTool.create({
        data: { agentId: agent.id, toolName: 't', mode: 'AUTO' },
      })
    }

    const ids = async (workspaceId: string, table: string, column = 'id') =>
      (
        await as<{ id: string }>(
          'steel_ai_ro',
          workspaceId,
          `SELECT ${column} AS id FROM ${table}`,
        )
      )
        .map((row) => row.id)
        .sort()

    expect(await ids(a.id, 'crm_leads')).toEqual([mine.id])
    expect(await ids(a.id, 'workspaces')).toEqual([a.id])
    // A child table without workspace_id.
    expect(await ids(a.id, 'steel_agent_tools', 'agent_id')).toEqual([
      agentA.id,
    ])
    // Whoever left still signs what they created.
    expect(await ids(a.id, 'users')).toEqual([ana.id, left.id].sort())
    for (const table of ['crm_leads', 'users', 'workspaces', 'steel_agents']) {
      expect(await ids('', table)).toEqual([])
    }
  })

  it('should refuse writes without a permission or a workspace', async () => {
    await expect(
      as('steel_ai_ro', 'any', "UPDATE crm_leads SET name = 'x'"),
    ).rejects.toThrow(/permission denied|read-only/)
    const [user, workspace] = await Promise.all([seedUser(), seedWorkspace()])
    await seedCrmLead(workspace.id, user.id)
    for (const other of ['', 'any']) {
      expect(
        await as(
          'steel_ai_rw',
          other,
          "UPDATE crm_leads SET name = 'x' RETURNING id",
        ),
      ).toEqual([])
    }
  })

  it('should bring the grants back after a restore dropped them', async () => {
    await prisma.$executeRawUnsafe(
      'REVOKE ALL ON ALL TABLES IN SCHEMA public FROM steel_ai_ro, steel_ai_rw',
    )
    await expect(
      as('steel_ai_ro', '', 'SELECT 1 FROM crm_leads'),
    ).rejects.toThrow(/permission denied/)
    await prisma.$executeRawUnsafe('SELECT ai_access.regrant()')
    expect(await as('steel_ai_ro', '', 'SELECT 1 FROM crm_leads')).toEqual([])
    expect(
      await as(
        'steel_ai_rw',
        '',
        "UPDATE crm_leads SET name = 'x' RETURNING id",
      ),
    ).toEqual([])
    await expect(
      as('steel_ai_ro', '', 'SELECT 1 FROM accounts'),
    ).rejects.toThrow(/permission denied/)
  })
})
