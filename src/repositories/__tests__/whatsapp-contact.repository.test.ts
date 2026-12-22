import { describe, expect, it, vi } from 'vitest'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { WhatsAppContactRepository } from '../whatsapp-contact.repository'

describe('WhatsAppContactRepository', () => {
  describe('create()', () => {
    it('should persist a contact', async () => {
      const workspace = await seedWorkspace()

      const result = await WhatsAppContactRepository.create({
        workspaceId: workspace.id,
        waId: '5511988887777',
        name: 'Maria Silva',
      })

      const contact = expectOk(result)
      expect(contact.waId).toBe('5511988887777')
    })

    it('should return CONFLICT for a duplicate waId in the same workspace', async () => {
      const workspace = await seedWorkspace()
      expectOk(
        await WhatsAppContactRepository.create({
          workspaceId: workspace.id,
          waId: '5511988887777',
        }),
      )

      const result = await WhatsAppContactRepository.create({
        workspaceId: workspace.id,
        waId: '5511988887777',
      })

      expectErr(result, 'CONFLICT')
    })
  })

  describe('upsertByWaId()', () => {
    it('should create the contact when it does not exist', async () => {
      const workspace = await seedWorkspace()

      const result = await WhatsAppContactRepository.upsertByWaId({
        workspaceId: workspace.id,
        waId: '5511988887777',
        name: 'Maria Silva',
      })

      expect(expectOk(result).name).toBe('Maria Silva')
    })

    it('should update the name on an existing contact without duplicating it', async () => {
      const workspace = await seedWorkspace()
      await WhatsAppContactRepository.upsertByWaId({
        workspaceId: workspace.id,
        waId: '5511988887777',
        name: 'Maria',
      })

      const result = await WhatsAppContactRepository.upsertByWaId({
        workspaceId: workspace.id,
        waId: '5511988887777',
        name: 'Maria Silva',
      })

      const contact = expectOk(result)
      expect(contact.name).toBe('Maria Silva')

      const list = expectOk(
        await WhatsAppContactRepository.listByWorkspace(workspace.id),
      )
      expect(list).toHaveLength(1)
    })
  })

  describe('listByWorkspace()', () => {
    it('should filter by search term across name and waId', async () => {
      const workspace = await seedWorkspace()
      await WhatsAppContactRepository.create({
        workspaceId: workspace.id,
        waId: '5511988887777',
        name: 'Maria Silva',
      })
      await WhatsAppContactRepository.create({
        workspaceId: workspace.id,
        waId: '5511977776666',
        name: 'João Souza',
      })

      const result = await WhatsAppContactRepository.listByWorkspace(
        workspace.id,
        'maria',
      )

      const list = expectOk(result)
      expect(list).toHaveLength(1)
      expect(list[0].name).toBe('Maria Silva')
    })

    it('should filter by description, case-insensitively', async () => {
      const workspace = await seedWorkspace()
      await WhatsAppContactRepository.create({
        workspaceId: workspace.id,
        waId: '5511988887777',
        name: 'Maria',
        description: 'Banco Itaú',
      })
      await WhatsAppContactRepository.create({
        workspaceId: workspace.id,
        waId: '5511977776666',
        name: 'João',
        description: 'Banco Bradesco',
      })

      const list = expectOk(
        await WhatsAppContactRepository.listByWorkspace(
          workspace.id,
          undefined,
          undefined,
          undefined,
          'itaú',
        ),
      )

      expect(list.map((contact) => contact.name)).toEqual(['Maria'])
    })

    it('should keep only contacts created from the given instant', async () => {
      const workspace = await seedWorkspace()
      const old = expectOk(
        await WhatsAppContactRepository.create({
          workspaceId: workspace.id,
          waId: '5511988887777',
          name: 'Antigo',
        }),
      )
      await prisma.whatsAppContact.update({
        where: { id: old.id },
        data: { createdAt: new Date('2026-10-27T02:59:59Z') },
      })
      const fresh = expectOk(
        await WhatsAppContactRepository.create({
          workspaceId: workspace.id,
          waId: '5511977776666',
          name: 'Novo',
        }),
      )
      await prisma.whatsAppContact.update({
        where: { id: fresh.id },
        data: { createdAt: new Date('2026-10-27T03:00:00Z') },
      })

      const list = expectOk(
        await WhatsAppContactRepository.listByWorkspace(
          workspace.id,
          undefined,
          undefined,
          new Date('2026-10-27T03:00:00Z'),
        ),
      )

      expect(list.map((contact) => contact.id)).toEqual([fresh.id])
    })
  })

  describe('listByWorkspace() reimported contacts', () => {
    async function seedContact(
      workspaceId: string,
      waId: string,
      createdAt: Date,
      importedAt?: Date,
    ) {
      const contact = expectOk(
        await WhatsAppContactRepository.create({ workspaceId, waId }),
      )
      await prisma.whatsAppContact.update({
        where: { id: contact.id },
        data: { createdAt, ...(importedAt ? { importedAt } : {}) },
      })
      return contact
    }

    it('should list a contact reimported today and skip one imported before', async () => {
      const workspace = await seedWorkspace()
      const from = new Date('2026-10-27T03:00:00Z')
      const reimported = await seedContact(
        workspace.id,
        '5511988887777',
        new Date('2026-09-01T15:00:00Z'),
        new Date('2026-10-27T12:00:00Z'),
      )
      await seedContact(
        workspace.id,
        '5511977776666',
        new Date('2026-09-01T15:00:00Z'),
        new Date('2026-10-26T12:00:00Z'),
      )
      await seedContact(
        workspace.id,
        '5511966665555',
        new Date('2026-09-01T15:00:00Z'),
      )

      const list = expectOk(
        await WhatsAppContactRepository.listByWorkspace(
          workspace.id,
          undefined,
          undefined,
          from,
        ),
      )

      expect(list.map((contact) => contact.id)).toEqual([reimported.id])
    })

    it('should fall back to the creation date when never imported', async () => {
      const workspace = await seedWorkspace()
      const fresh = await seedContact(
        workspace.id,
        '5511988887777',
        new Date('2026-10-27T12:00:00Z'),
      )

      const list = expectOk(
        await WhatsAppContactRepository.listByWorkspace(
          workspace.id,
          undefined,
          undefined,
          new Date('2026-10-27T03:00:00Z'),
        ),
      )

      expect(list.map((contact) => contact.id)).toEqual([fresh.id])
    })
  })

  describe('listByWorkspace() conversation count', () => {
    it('should include the number of conversations for each contact', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const contact = expectOk(
        await WhatsAppContactRepository.create({
          workspaceId: workspace.id,
          waId: '5511988887777',
        }),
      )
      const connection = await prisma.whatsAppConnection.create({
        data: {
          workspaceId: workspace.id,
          provider: 'ZAPI',
          label: 'Suporte',
          phoneNumber: '5511999999999',
          zapiInstanceId: 'instance-count-test',
          encryptedZapiToken: 'enc:token',
          createdById: user.id,
        },
      })
      await prisma.whatsAppConversation.create({
        data: {
          workspaceId: workspace.id,
          connectionId: connection.id,
          contactId: contact.id,
        },
      })

      const list = expectOk(
        await WhatsAppContactRepository.listByWorkspace(workspace.id),
      )

      expect(list[0]._count.conversations).toBe(1)
    })
  })

  describe('description field', () => {
    it('should persist and update the description', async () => {
      const workspace = await seedWorkspace()
      const created = expectOk(
        await WhatsAppContactRepository.create({
          workspaceId: workspace.id,
          waId: '5511988887777',
          description: 'Cliente VIP',
        }),
      )
      expect(created.description).toBe('Cliente VIP')

      const updated = expectOk(
        await WhatsAppContactRepository.update(created.id, {
          description: 'Cliente VIP — renovar contrato',
        }),
      )
      expect(updated.description).toBe('Cliente VIP — renovar contrato')
    })
  })

  describe('delete()', () => {
    it('should remove the contact', async () => {
      const workspace = await seedWorkspace()
      const created = expectOk(
        await WhatsAppContactRepository.create({
          workspaceId: workspace.id,
          waId: '5511988887777',
        }),
      )

      expectOk(await WhatsAppContactRepository.delete(created.id))

      const found = await WhatsAppContactRepository.findById(
        created.id,
        workspace.id,
      )
      expect(expectOk(found)).toBeNull()
    })
  })

  describe('setBroadcastOptOut()', () => {
    it('should record and clear the opt-out', async () => {
      const workspace = await seedWorkspace()
      const contact = expectOk(
        await WhatsAppContactRepository.create({
          workspaceId: workspace.id,
          waId: '5511911112222',
        }),
      )
      const at = new Date('2026-09-18T10:00:00.000Z')

      const optedOut = expectOk(
        await WhatsAppContactRepository.setBroadcastOptOut(contact.id, {
          at,
          source: 'KEYWORD',
        }),
      )
      expect(optedOut.broadcastOptedOutAt).toEqual(at)
      expect(optedOut.broadcastOptOutSource).toBe('KEYWORD')

      const cleared = expectOk(
        await WhatsAppContactRepository.setBroadcastOptOut(contact.id, null),
      )
      expect(cleared.broadcastOptedOutAt).toBeNull()
      expect(cleared.broadcastOptOutSource).toBeNull()
    })
  })

  describe('listBroadcastEligibleIds()', () => {
    it('should drop opted-out contacts and contacts from other workspaces', async () => {
      const [workspace, other] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
      ])
      const [active, optedOut, foreign] = await Promise.all([
        prisma.whatsAppContact.create({
          data: { workspaceId: workspace.id, waId: '5511900000001' },
        }),
        prisma.whatsAppContact.create({
          data: {
            workspaceId: workspace.id,
            waId: '5511900000002',
            broadcastOptedOutAt: new Date(),
            broadcastOptOutSource: 'KEYWORD',
          },
        }),
        prisma.whatsAppContact.create({
          data: { workspaceId: other.id, waId: '5511900000003' },
        }),
      ])

      const ids = expectOk(
        await WhatsAppContactRepository.listBroadcastEligibleIds(workspace.id, [
          active.id,
          optedOut.id,
          foreign.id,
        ]),
      )
      expect(ids).toEqual([active.id])
    })

    it('should short-circuit an empty id list without querying', async () => {
      const spy = vi.spyOn(prisma.whatsAppContact, 'findMany')
      expect(
        expectOk(
          await WhatsAppContactRepository.listBroadcastEligibleIds('w', []),
        ),
      ).toEqual([])
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    })
  })

  describe('lookups', () => {
    it('should find by id scoped to the workspace and by waId', async () => {
      const [workspace, other] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
      ])
      const contact = await prisma.whatsAppContact.create({
        data: { workspaceId: workspace.id, waId: '5511911110001' },
      })

      expect(
        expectOk(
          await WhatsAppContactRepository.findById(contact.id, workspace.id),
        )?.id,
      ).toBe(contact.id)
      expect(
        expectOk(
          await WhatsAppContactRepository.findById(contact.id, other.id),
        ),
      ).toBeNull()
      expect(
        expectOk(
          await WhatsAppContactRepository.findByWaId(
            workspace.id,
            '5511911110001',
          ),
        )?.id,
      ).toBe(contact.id)
      expect(
        expectOk(
          await WhatsAppContactRepository.findByWaId(other.id, '5511911110001'),
        ),
      ).toBeNull()
    })

    it('should find many by waIds within the workspace only', async () => {
      const [workspace, other] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
      ])
      await prisma.whatsAppContact.createMany({
        data: [
          { workspaceId: workspace.id, waId: '5511922220001' },
          { workspaceId: workspace.id, waId: '5511922220002' },
          { workspaceId: other.id, waId: '5511922220003' },
        ],
      })

      const found = expectOk(
        await WhatsAppContactRepository.findManyByWaIds(workspace.id, [
          '5511922220001',
          '5511922220003',
        ]),
      )
      expect(found.map((c) => c.waId)).toEqual(['5511922220001'])
      expect(
        expectOk(
          await WhatsAppContactRepository.findManyByWaIds(workspace.id, []),
        ),
      ).toEqual([])
    })
  })

  describe('upsertByWaId() without profile data', () => {
    it('should keep the stored name and avatar when none are given', async () => {
      const workspace = await seedWorkspace()
      await prisma.whatsAppContact.create({
        data: {
          workspaceId: workspace.id,
          waId: '5511933330001',
          name: 'Maria',
          avatarUrl: 'https://x.test/a.png',
        },
      })

      const contact = expectOk(
        await WhatsAppContactRepository.upsertByWaId({
          workspaceId: workspace.id,
          waId: '5511933330001',
        }),
      )
      expect(contact.name).toBe('Maria')
      expect(contact.avatarUrl).toBe('https://x.test/a.png')

      const updated = expectOk(
        await WhatsAppContactRepository.upsertByWaId({
          workspaceId: workspace.id,
          waId: '5511933330001',
          avatarUrl: 'https://x.test/b.png',
        }),
      )
      expect(updated.avatarUrl).toBe('https://x.test/b.png')
    })
  })

  describe('database failures', () => {
    it('should return DATABASE_ERROR for writes on missing rows or FKs', async () => {
      expectErr(
        await WhatsAppContactRepository.create({
          workspaceId: 'missing',
          waId: '1',
        }),
        'DATABASE_ERROR',
      )
      expectErr(
        await WhatsAppContactRepository.upsertByWaId({
          workspaceId: 'missing',
          waId: '1',
        }),
        'DATABASE_ERROR',
      )
      expectErr(
        await WhatsAppContactRepository.update('missing', { name: 'x' }),
        'DATABASE_ERROR',
      )
      expectErr(
        await WhatsAppContactRepository.setBroadcastOptOut('missing', null),
        'DATABASE_ERROR',
      )
      expectErr(
        await WhatsAppContactRepository.delete('missing'),
        'DATABASE_ERROR',
      )
    })

    it('should return DATABASE_ERROR when reads throw', async () => {
      const contact = prisma.whatsAppContact
      vi.spyOn(contact, 'findMany')
        .mockRejectedValueOnce(new Error('boom'))
        .mockRejectedValueOnce(new Error('boom'))
        .mockRejectedValueOnce(new Error('boom'))
      vi.spyOn(contact, 'findFirst').mockRejectedValueOnce(new Error('boom'))
      vi.spyOn(contact, 'findUnique').mockRejectedValueOnce(new Error('boom'))

      expectErr(
        await WhatsAppContactRepository.listByWorkspace('w'),
        'DATABASE_ERROR',
      )
      expectErr(
        await WhatsAppContactRepository.findManyByWaIds('w', ['1']),
        'DATABASE_ERROR',
      )
      expectErr(
        await WhatsAppContactRepository.listBroadcastEligibleIds('w', ['c']),
        'DATABASE_ERROR',
      )
      expectErr(
        await WhatsAppContactRepository.findById('c', 'w'),
        'DATABASE_ERROR',
      )
      expectErr(
        await WhatsAppContactRepository.findByWaId('w', '1'),
        'DATABASE_ERROR',
      )
    })
  })
})

describe('WhatsAppContactRepository BSUID identity', () => {
  it('should create a BSUID-only contact keyed by the BSUID', async () => {
    const workspace = await seedWorkspace()

    const contact = expectOk(
      await WhatsAppContactRepository.upsertByWaId({
        workspaceId: workspace.id,
        waId: 'BR.111',
        bsuid: 'BR.111',
        username: 'maria',
      }),
    )

    expect(contact).toMatchObject({
      waId: 'BR.111',
      bsuid: 'BR.111',
      username: 'maria',
    })
  })

  it('should adopt the phone when it shows up for a known BSUID', async () => {
    const workspace = await seedWorkspace()
    const first = expectOk(
      await WhatsAppContactRepository.upsertByWaId({
        workspaceId: workspace.id,
        waId: 'BR.111',
        bsuid: 'BR.111',
      }),
    )

    const second = expectOk(
      await WhatsAppContactRepository.upsertByWaId({
        workspaceId: workspace.id,
        waId: '5513991374570',
        bsuid: 'BR.111',
      }),
    )

    expect(second.id).toBe(first.id)
    expect(second.waId).toBe('5513991374570')
  })

  it('should follow a BSUID change reported by Meta', async () => {
    const workspace = await seedWorkspace()
    const contact = expectOk(
      await WhatsAppContactRepository.upsertByWaId({
        workspaceId: workspace.id,
        waId: '5513991374570',
        bsuid: 'BR.111',
      }),
    )

    const changed = expectOk(
      await WhatsAppContactRepository.applyIdentityChange({
        workspaceId: workspace.id,
        previousBsuid: 'BR.111',
        bsuid: 'BR.222',
      }),
    )

    expect(changed?.id).toBe(contact.id)
    expect(changed?.bsuid).toBe('BR.222')
  })
})

describe('WhatsAppContactRepository.deleteWithoutWhatsapp()', () => {
  it('deletes only the contacts checked as having no WhatsApp', async () => {
    const workspace = await seedWorkspace()
    const without = expectOk(
      await WhatsAppContactRepository.create({
        workspaceId: workspace.id,
        waId: '5511911110001',
      }),
    )
    const withWhatsapp = expectOk(
      await WhatsAppContactRepository.create({
        workspaceId: workspace.id,
        waId: '5511911110002',
      }),
    )
    const unchecked = expectOk(
      await WhatsAppContactRepository.create({
        workspaceId: workspace.id,
        waId: '5511911110003',
      }),
    )
    await prisma.whatsAppContact.update({
      where: { id: without.id },
      data: { hasWhatsapp: false },
    })
    await prisma.whatsAppContact.update({
      where: { id: withWhatsapp.id },
      data: { hasWhatsapp: true },
    })

    const result = expectOk(
      await WhatsAppContactRepository.deleteWithoutWhatsapp(workspace.id, [
        without.id,
        withWhatsapp.id,
        unchecked.id,
      ]),
    )

    expect(result.contactIds).toEqual([without.id])
    const left = await prisma.whatsAppContact.findMany({
      where: { workspaceId: workspace.id },
      select: { id: true },
    })
    expect(left.map((row) => row.id).sort()).toEqual(
      [withWhatsapp.id, unchecked.id].sort(),
    )
  })

  it('does nothing for an empty list', async () => {
    const workspace = await seedWorkspace()
    expect(
      expectOk(
        await WhatsAppContactRepository.deleteWithoutWhatsapp(workspace.id, []),
      ),
    ).toEqual({ contactIds: [], conversationIds: [] })
  })
})
