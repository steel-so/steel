import { describe, expect, it } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import {
  type NewBlock,
  CrmCommunicationBlockRepository as Repo,
} from '../crm-communication-block.repository'

const NOW = new Date('2026-06-01T00:00:00.000Z')
const PAST = new Date('2026-01-01T00:00:00.000Z')
const FUTURE = new Date('2027-01-01T00:00:00.000Z')

function block(workspaceId: string, overrides?: Partial<NewBlock>): NewBlock {
  return {
    workspaceId,
    kind: 'EMAIL',
    value: 'a@example.com',
    channelScope: 'ALL',
    reason: 'MANUAL',
    note: null,
    source: 'USER',
    createdById: null,
    expiresAt: null,
    ...overrides,
  }
}

async function create(workspaceId: string, overrides?: Partial<NewBlock>) {
  const created = expectOk(await Repo.create(block(workspaceId, overrides)))
  if (!created) throw new Error('block was not created')
  return created
}

describe('CrmCommunicationBlockRepository', () => {
  describe('create() / createMany()', () => {
    it('should return null when an active block of the same target exists', async () => {
      const workspace = await seedWorkspace()
      const first = await create(workspace.id)
      expect(first.value).toBe('a@example.com')
      expect(expectOk(await Repo.create(block(workspace.id)))).toBeNull()
      expect(
        expectOk(
          await Repo.create(block(workspace.id, { channelScope: 'EMAIL' })),
        ),
      ).not.toBeNull()
    })

    it('should return a db error for an unknown workspace', async () => {
      expect((await Repo.create(block('missing'))).ok).toBe(false)
      expect((await Repo.createMany([block('missing')])).ok).toBe(false)
    })

    it('should insert many blocks skipping duplicates', async () => {
      const workspace = await seedWorkspace()
      await create(workspace.id)
      expect(
        expectOk(
          await Repo.createMany([
            block(workspace.id),
            block(workspace.id, { value: 'b@example.com' }),
            block(workspace.id, { kind: 'PHONE', value: '5511999990000' }),
          ]),
        ),
      ).toBe(2)
      expect(expectOk(await Repo.createMany([]))).toBe(0)
    })
  })

  describe('findActiveMatches()', () => {
    it('should match by e-mail, domain and phone among active blocks only', async () => {
      const workspace = await seedWorkspace()
      const other = await seedWorkspace()
      const mail = await create(workspace.id)
      const domain = await create(workspace.id, {
        kind: 'DOMAIN',
        value: 'spam.com',
      })
      const phone = await create(workspace.id, {
        kind: 'PHONE',
        value: '5511999990000',
      })
      await create(workspace.id, {
        value: 'expired@example.com',
        expiresAt: PAST,
      })
      const future = await create(workspace.id, {
        value: 'future@example.com',
        expiresAt: FUTURE,
      })
      const removed = await create(workspace.id, { value: 'gone@example.com' })
      await Repo.remove(workspace.id, removed.id, {
        removedById: 'u',
        removedReason: 'x',
        now: NOW,
      })
      await create(other.id)

      const matches = expectOk(
        await Repo.findActiveMatches(
          workspace.id,
          {
            emails: [
              'a@example.com',
              'expired@example.com',
              'future@example.com',
              'gone@example.com',
            ],
            domains: ['spam.com'],
            phones: ['5511999990000'],
          },
          NOW,
        ),
      )
      expect(matches.map((m) => m.id).sort()).toEqual(
        [mail.id, domain.id, phone.id, future.id].sort(),
      )
    })

    it('should return nothing for an empty lookup', async () => {
      const workspace = await seedWorkspace()
      await create(workspace.id)
      expect(
        expectOk(
          await Repo.findActiveMatches(
            workspace.id,
            { emails: [], domains: [], phones: [] },
            NOW,
          ),
        ),
      ).toEqual([])
    })
  })

  describe('legacy opt-outs', () => {
    it('should read e-mail opt-outs in lower case', async () => {
      const workspace = await seedWorkspace()
      await prisma.crmEmailOptOut.create({
        data: {
          workspaceId: workspace.id,
          email: 'x@example.com',
          source: 'LINK',
        },
      })
      expect(
        expectOk(await Repo.findLegacyEmailOptOuts(workspace.id, [])),
      ).toEqual([])
      expect(
        expectOk(
          await Repo.findLegacyEmailOptOuts(workspace.id, [
            'x@example.com',
            'y@example.com',
          ]),
        ),
      ).toEqual(['x@example.com'])
    })

    it('should read WhatsApp contacts that opted out of broadcasts', async () => {
      const workspace = await seedWorkspace()
      await prisma.whatsAppContact.create({
        data: {
          workspaceId: workspace.id,
          waId: '5511',
          broadcastOptedOutAt: NOW,
        },
      })
      await prisma.whatsAppContact.create({
        data: { workspaceId: workspace.id, waId: '5522' },
      })
      expect(
        expectOk(await Repo.findLegacyWhatsAppOptOuts(workspace.id, [])),
      ).toEqual([])
      expect(
        expectOk(
          await Repo.findLegacyWhatsAppOptOuts(workspace.id, ['5511', '5522']),
        ),
      ).toEqual(['5511'])
    })
  })

  describe('list()', () => {
    it('should filter, search and paginate', async () => {
      const workspace = await seedWorkspace()
      const spam = await create(workspace.id, {
        kind: 'DOMAIN',
        value: 'spam.com',
        reason: 'COMPLAINT',
        source: 'IMPORT',
        note: 'Reclamou Muito',
      })
      const mail = await create(workspace.id, { value: 'ana@example.com' })
      const removed = await create(workspace.id, { value: 'old@example.com' })
      await Repo.remove(workspace.id, removed.id, {
        removedById: 'u',
        removedReason: 'x',
        now: NOW,
      })

      const base = { includeRemoved: false, page: 1, pageSize: 10 }
      const ids = async (
        filter: Partial<typeof base> & Record<string, unknown>,
      ) => expectOk(await Repo.list(workspace.id, { ...base, ...filter }))

      expect((await ids({})).total).toBe(2)
      expect((await ids({ includeRemoved: true })).total).toBe(3)
      expect((await ids({ kind: 'DOMAIN' })).rows.map((r) => r.id)).toEqual([
        spam.id,
      ])
      expect(
        (await ids({ reason: 'COMPLAINT' })).rows.map((r) => r.id),
      ).toEqual([spam.id])
      expect((await ids({ source: 'IMPORT' })).rows.map((r) => r.id)).toEqual([
        spam.id,
      ])
      expect((await ids({ search: 'ANA@' })).rows.map((r) => r.id)).toEqual([
        mail.id,
      ])
      expect((await ids({ search: 'reclamou' })).rows.map((r) => r.id)).toEqual(
        [spam.id],
      )
      const page = await ids({ page: 2, pageSize: 1 })
      expect(page.rows).toHaveLength(1)
      expect(page.total).toBe(2)
    })
  })

  describe('listAllActive() / findActiveByTargets()', () => {
    it('should export only active blocks', async () => {
      const workspace = await seedWorkspace()
      const active = await create(workspace.id)
      await create(workspace.id, { value: 'b@example.com', expiresAt: PAST })
      const rows = expectOk(await Repo.listAllActive(workspace.id, NOW))
      expect(rows.map((r) => r.id)).toEqual([active.id])
    })

    it('should resolve exact targets with their scope', async () => {
      const workspace = await seedWorkspace()
      await create(workspace.id, { channelScope: 'WHATSAPP' })
      await create(workspace.id, { kind: 'DOMAIN', value: 'spam.com' })

      expect(
        expectOk(await Repo.findActiveByTargets(workspace.id, [], NOW)),
      ).toEqual([])
      const rows = expectOk(
        await Repo.findActiveByTargets(
          workspace.id,
          [
            { kind: 'EMAIL', value: 'a@example.com' },
            { kind: 'DOMAIN', value: 'nope.com' },
          ],
          NOW,
        ),
      )
      expect(rows).toEqual([
        { kind: 'EMAIL', value: 'a@example.com', scope: 'WHATSAPP' },
      ])
    })
  })

  describe('findById() / closeExpired() / remove()', () => {
    it('should find a block inside its workspace', async () => {
      const workspace = await seedWorkspace()
      const other = await seedWorkspace()
      const created = await create(workspace.id)
      expect(expectOk(await Repo.findById(workspace.id, created.id))?.id).toBe(
        created.id,
      )
      expect(expectOk(await Repo.findById(other.id, created.id))).toBeNull()
    })

    it('should close expired blocks only', async () => {
      const workspace = await seedWorkspace()
      const expired = await create(workspace.id, { expiresAt: PAST })
      const valid = await create(workspace.id, {
        value: 'b@example.com',
        expiresAt: FUTURE,
      })

      expect(
        expectOk(
          await Repo.closeExpired(
            workspace.id,
            'EMAIL',
            ['a@example.com', 'b@example.com'],
            NOW,
          ),
        ),
      ).toBe(1)
      const closed = await prisma.crmCommunicationBlock.findUniqueOrThrow({
        where: { id: expired.id },
      })
      expect(closed).toMatchObject({
        removedAt: NOW,
        removedReason: 'Expirado',
      })
      expect(
        (
          await prisma.crmCommunicationBlock.findUniqueOrThrow({
            where: { id: valid.id },
          })
        ).removedAt,
      ).toBeNull()
    })

    it('should remove a block once and report not found afterwards', async () => {
      const workspace = await seedWorkspace()
      const user = await seedUser()
      const created = await create(workspace.id)
      const input = { removedById: user.id, removedReason: 'Pedido', now: NOW }

      const removed = expectOk(
        await Repo.remove(workspace.id, created.id, input),
      )
      expect(removed).toMatchObject({
        removedAt: NOW,
        removedById: user.id,
        removedReason: 'Pedido',
      })
      expectErr(
        await Repo.remove(workspace.id, created.id, input),
        'RESOURCE_NOT_FOUND',
      )
    })
  })
})
