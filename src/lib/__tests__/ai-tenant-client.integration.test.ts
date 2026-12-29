import type { PrismaClient } from '@prisma/client'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { seedCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { seedMembership } from '@/src/__tests__/factories/membership.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import {
  createTenantClient,
  flattenUniqueWhere,
  routeByScope,
} from '@/src/lib/ai/tenant-client'
import {
  ReadOnlyScopeError,
  runAsSystem,
  runReadOnly,
} from '@/src/lib/db-scope'
import { prisma } from '@/src/lib/prisma'

let reader: PrismaClient
let routed: PrismaClient

beforeAll(async () => {
  await prisma.$executeRawUnsafe(
    "ALTER ROLE steel_ai_ro LOGIN PASSWORD 'test-only'",
  )
  const url = new URL(process.env.DATABASE_URL as string)
  url.username = 'steel_ai_ro'
  url.password = 'test-only'
  reader = createTenantClient(url.toString(), 3)
  routed = routeByScope(prisma, reader)
})

afterAll(() => reader.$disconnect())

async function seedTenant() {
  const [user, workspace] = await Promise.all([seedUser(), seedWorkspace()])
  await seedMembership({ userId: user.id, workspaceId: workspace.id })
  const lead = await seedCrmLead(workspace.id, user.id)
  const read = <T>(fn: () => Promise<T>) =>
    runReadOnly(
      { label: 'test', workspaceId: workspace.id, userId: user.id },
      fn,
    )
  return { user, workspace, lead, read }
}

describe('client of the AI login', () => {
  it('should not see another workspace, however the query is made', async () => {
    const [a, b] = await Promise.all([seedTenant(), seedTenant()])
    const theirs = { where: { id: b.lead.id } }
    await a.read(async () => {
      expect(await routed.crmLead.findUnique(theirs)).toBeNull()
      expect(await routed.crmLead.findFirst(theirs)).toBeNull()
      expect(await routed.crmLead.count()).toBe(1)
      expect(
        await routed.$transaction([
          routed.crmLead.count(),
          routed.crmLead.findUnique(theirs),
        ]),
      ).toEqual([1, null])
      expect(
        await routed.$transaction((tx) => tx.crmLead.findUnique(theirs)),
      ).toBeNull()
      expect(
        await routed.$queryRaw`SELECT id FROM crm_leads WHERE id = ${b.lead.id}`,
      ).toEqual([])
      await expect(
        routed.crmLead.findUniqueOrThrow(theirs),
      ).rejects.toMatchObject({ code: 'P2025' })
    })
  })

  it('should answer each workspace when both ask in the same tick', async () => {
    const tenants = await Promise.all([seedTenant(), seedTenant()])
    const found = await Promise.all(
      Array.from({ length: 20 }, (_, i) => tenants[i % 2]).map((t) =>
        t.read(() => routed.crmLead.findUnique({ where: { id: t.lead.id } })),
      ),
    )
    expect(found.map((lead) => lead?.id)).toEqual(
      found.map((_, i) => tenants[i % 2].lead.id),
    )
  })

  it('should find by a compound key and keep the author', async () => {
    const { user, workspace, lead, read } = await seedTenant()
    await read(async () => {
      const membership = await routed.membership.findUnique({
        where: {
          userId_workspaceId: { userId: user.id, workspaceId: workspace.id },
        },
        include: { user: true },
      })
      expect(membership?.user.id).toBe(user.id)
      const found = await routed.crmLead.findUnique({
        where: { id: lead.id },
        include: { createdBy: true },
      })
      expect(found?.createdBy.id).toBe(user.id)
    })
    expect(flattenUniqueWhere({ a_b: { a: 1, b: 2 }, OR: [{ c: 1 }] })).toEqual(
      { a: 1, b: 2, OR: [{ c: 1 }] },
    )
  })

  it('should recover the connection after a failed query', async () => {
    const { read } = await seedTenant()
    for (let i = 0; i < 6; i++) {
      await expect(
        read(() => routed.$queryRaw`SELECT 1 FROM accounts`),
      ).rejects.toThrow(/permission denied/)
    }
    expect(await read(() => routed.crmLead.count())).toBe(1)
  })

  it('should refuse writes, and need a workspace', async () => {
    const { workspace, lead, read } = await seedTenant()
    const rename = () =>
      routed.crmLead.update({ where: { id: lead.id }, data: { name: 'x' } })
    await expect(read(rename)).rejects.toThrow(ReadOnlyScopeError)
    // Past the guard of the application, the database refuses it too.
    await expect(
      read(
        () =>
          routed.$queryRaw`SELECT nextval(pg_get_serial_sequence('crm_leads', 'id')), lo_create(0)`,
      ),
    ).rejects.toThrow()
    await expect(reader.crmLead.count()).rejects.toThrow(/needs a workspace/)
    // Outside the scope, and in the bookkeeping of Steel, nothing changed.
    await rename()
    await read(() => runAsSystem(rename))
    expect(
      await routed.crmLead.count({ where: { workspaceId: workspace.id } }),
    ).toBe(1)
  })
})
