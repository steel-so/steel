import { describe, expect, it } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import {
  type CrmNotificationEventInput,
  CrmNotificationEventRepository as Repo,
} from '../crm-notification-event.repository'

const NOW = new Date('2026-06-01T12:00:00.000Z')
const hours = (n: number) => new Date(NOW.getTime() + n * 3_600_000)

async function seedBase() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  return { workspace, user }
}

function input(
  workspaceId: string,
  userId: string,
  overrides?: Partial<CrmNotificationEventInput>,
): CrmNotificationEventInput {
  return {
    workspaceId,
    userId,
    kind: 'TASK_DUE',
    entityId: 'task-1',
    windowKey: '2026-06-01',
    status: 'DELIVERED',
    inApp: true,
    email: false,
    title: 'Título',
    body: 'Corpo',
    href: null,
    ...overrides,
  }
}

describe('CrmNotificationEventRepository', () => {
  describe('createIfAbsent()', () => {
    it('should insert once per user, kind, entity and window', async () => {
      const { workspace, user } = await seedBase()
      expect(
        expectOk(await Repo.createIfAbsent(input(workspace.id, user.id))),
      ).toBe(true)
      expect(
        expectOk(await Repo.createIfAbsent(input(workspace.id, user.id))),
      ).toBe(false)
      expect(
        expectOk(
          await Repo.createIfAbsent(
            input(workspace.id, user.id, { windowKey: '2026-06-02' }),
          ),
        ),
      ).toBe(true)
    })

    it('should return a db error for an unknown user', async () => {
      const { workspace } = await seedBase()
      expect(
        (await Repo.createIfAbsent(input(workspace.id, 'missing'))).ok,
      ).toBe(false)
    })
  })

  describe('counters', () => {
    it('should count delivered notices since a date', async () => {
      const { workspace, user } = await seedBase()
      await Repo.createIfAbsent(
        input(workspace.id, user.id, { entityId: 'a', deliveredAt: hours(-1) }),
      )
      await Repo.createIfAbsent(
        input(workspace.id, user.id, {
          entityId: 'b',
          deliveredAt: hours(-48),
        }),
      )
      await Repo.createIfAbsent(
        input(workspace.id, user.id, { entityId: 'c', status: 'DIGESTED' }),
      )

      expect(
        expectOk(
          await Repo.countDeliveredSince(workspace.id, user.id, hours(-24)),
        ),
      ).toBe(1)
      expect(
        expectOk(
          await Repo.countDeliveredSince(workspace.id, user.id, hours(-100)),
        ),
      ).toBe(2)
    })

    it('should count digested notices since a date', async () => {
      const { workspace, user } = await seedBase()
      await Repo.createIfAbsent(
        input(workspace.id, user.id, { entityId: 'a', status: 'DIGESTED' }),
      )
      await Repo.createIfAbsent(
        input(workspace.id, user.id, { entityId: 'b', status: 'DELIVERED' }),
      )

      expect(
        expectOk(
          await Repo.countDigestedSince(
            workspace.id,
            user.id,
            new Date(Date.now() - 60_000),
          ),
        ),
      ).toBe(1)
      expect(
        expectOk(
          await Repo.countDigestedSince(
            workspace.id,
            user.id,
            new Date(Date.now() + 60_000),
          ),
        ),
      ).toBe(0)
    })
  })

  describe('listDue() / claimDeferred()', () => {
    it('should list deferred notices that are due, oldest first, up to the limit', async () => {
      const { workspace, user } = await seedBase()
      await Repo.createIfAbsent(
        input(workspace.id, user.id, {
          entityId: 'late',
          status: 'DEFERRED',
          deliverAt: hours(-1),
        }),
      )
      await Repo.createIfAbsent(
        input(workspace.id, user.id, {
          entityId: 'early',
          status: 'DEFERRED',
          deliverAt: hours(-5),
        }),
      )
      await Repo.createIfAbsent(
        input(workspace.id, user.id, {
          entityId: 'future',
          status: 'DEFERRED',
          deliverAt: hours(5),
        }),
      )
      await Repo.createIfAbsent(
        input(workspace.id, user.id, { entityId: 'done' }),
      )

      const due = expectOk(await Repo.listDue(NOW, 10))
      expect(due.map((r) => r.entityId)).toEqual(['early', 'late'])
      expect(expectOk(await Repo.listDue(NOW, 1))).toHaveLength(1)
    })

    it('should release a deferred notice exactly once', async () => {
      const { workspace, user } = await seedBase()
      await Repo.createIfAbsent(
        input(workspace.id, user.id, {
          entityId: 'a',
          status: 'DEFERRED',
          deliverAt: hours(-1),
        }),
      )
      await Repo.createIfAbsent(
        input(workspace.id, user.id, {
          entityId: 'b',
          status: 'DEFERRED',
          deliverAt: hours(-1),
        }),
      )
      const [a, b] = await Promise.all(
        ['a', 'b'].map((entityId) =>
          prisma.crmNotificationEvent.findFirstOrThrow({ where: { entityId } }),
        ),
      )

      expect(
        expectOk(await Repo.claimDeferred(a?.id ?? '', 'DELIVERED', NOW)),
      ).toBe(true)
      expect(
        expectOk(await Repo.claimDeferred(a?.id ?? '', 'DELIVERED', NOW)),
      ).toBe(false)
      expect(
        expectOk(await Repo.claimDeferred(b?.id ?? '', 'DIGESTED', NOW)),
      ).toBe(true)

      const delivered = await prisma.crmNotificationEvent.findUniqueOrThrow({
        where: { id: a?.id },
      })
      expect(delivered).toMatchObject({
        status: 'DELIVERED',
        deliveredAt: NOW,
        deliverAt: null,
      })
      const digested = await prisma.crmNotificationEvent.findUniqueOrThrow({
        where: { id: b?.id },
      })
      expect(digested).toMatchObject({
        status: 'DIGESTED',
        deliveredAt: null,
        deliverAt: null,
      })
    })
  })

  describe('refreshDigest()', () => {
    it('should rewrite the digest notification and mark it unread', async () => {
      const { workspace, user } = await seedBase()
      const base = {
        workspaceId: workspace.id,
        userId: user.id,
        kind: 'SD_DIGEST' as const,
        title: 'Antigo',
        body: 'Antigo',
      }
      await prisma.notification.create({
        data: { ...base, dedupeKey: 'digest:1', readAt: NOW },
      })
      await prisma.notification.create({
        data: { ...base, dedupeKey: 'digest:2', readAt: NOW },
      })

      expect(
        expectOk(
          await Repo.refreshDigest({
            workspaceId: workspace.id,
            userId: user.id,
            dedupeKey: 'digest:1',
            title: 'Novo',
            body: '3 avisos',
          }),
        ),
      ).toBe(1)
      const refreshed = await prisma.notification.findFirstOrThrow({
        where: { dedupeKey: 'digest:1' },
      })
      expect(refreshed).toMatchObject({
        title: 'Novo',
        body: '3 avisos',
        readAt: null,
      })
      expect(
        (
          await prisma.notification.findFirstOrThrow({
            where: { dedupeKey: 'digest:2' },
          })
        ).readAt,
      ).toEqual(NOW)
      expect(
        expectOk(
          await Repo.refreshDigest({
            workspaceId: workspace.id,
            userId: user.id,
            dedupeKey: 'none',
            title: 'x',
            body: 'x',
          }),
        ),
      ).toBe(0)
    })
  })

  describe('lookups', () => {
    it('should load contacts for the given users', async () => {
      const a = await seedUser({ name: 'Ana' })
      const b = await seedUser({ name: 'Bia' })
      await seedUser()

      expect(expectOk(await Repo.listContacts([]))).toEqual([])
      const rows = expectOk(await Repo.listContacts([a.id, b.id]))
      expect(rows.map((r) => r.name).sort()).toEqual(['Ana', 'Bia'])
      expect(rows[0]).toHaveProperty('email')
    })

    it('should load the workspace label or null', async () => {
      const workspace = await seedWorkspace({ name: 'Acme' })
      expect(expectOk(await Repo.findWorkspaceLabel(workspace.id))).toEqual({
        name: 'Acme',
        slug: workspace.slug,
      })
      expect(expectOk(await Repo.findWorkspaceLabel('missing'))).toBeNull()
    })
  })
})
