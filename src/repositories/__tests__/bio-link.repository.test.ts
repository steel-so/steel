import type { Prisma } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'
import { seedCrmForm } from '@/src/__tests__/factories/crm-form.factory'
import { seedSite } from '@/src/__tests__/factories/site.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import {
  BioLinkEventRepository,
  BioLinkLookupRepository,
  BioLinkRepository,
} from '../bio-link.repository'

let counter = 0

async function seedBioLink(
  workspaceId: string,
  createdById: string,
  slug?: string,
) {
  counter += 1
  return expectOk(
    await BioLinkRepository.create({
      workspaceId,
      createdById,
      name: `Bio ${counter}`,
      slug: slug ?? `bio-${counter}-${Date.now()}`,
      title: 'Minha bio',
      theme: {},
      blocks: [],
    }),
  )
}

async function seedBase() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  return { workspace, user }
}

describe('BioLinkRepository', () => {
  describe('create()', () => {
    it('should persist a draft page', async () => {
      const { workspace, user } = await seedBase()

      const bio = await seedBioLink(workspace.id, user.id, 'minha-bio')

      expect(bio.slug).toBe('minha-bio')
      expect(bio.status).toBe('DRAFT')
    })

    it('should return BIO_LINK_SLUG_TAKEN for a duplicate slug', async () => {
      const { workspace, user } = await seedBase()
      await seedBioLink(workspace.id, user.id, 'repetido')

      const result = await BioLinkRepository.create({
        workspaceId: workspace.id,
        createdById: user.id,
        name: 'Outra',
        slug: 'repetido',
        title: 'Outra',
        theme: {},
        blocks: [],
      })

      expectErr(result, 'BIO_LINK_SLUG_TAKEN')
    })

    it('should return DATABASE_ERROR for any other failure', async () => {
      vi.spyOn(prisma.bioLink, 'create').mockRejectedValueOnce(
        new Error('db down'),
      )

      const result = await BioLinkRepository.create({
        workspaceId: 'w',
        createdById: 'u',
        name: 'x',
        slug: 'x',
        title: 'x',
        theme: {},
        blocks: [],
      })

      expectErr(result, 'DATABASE_ERROR')
    })
  })

  describe('listByWorkspace() / countByWorkspace()', () => {
    it('should list and count only live pages of the workspace', async () => {
      const { workspace, user } = await seedBase()
      const other = await seedWorkspace()
      const kept = await seedBioLink(workspace.id, user.id)
      const deleted = await seedBioLink(workspace.id, user.id)
      await prisma.bioLink.update({
        where: { id: deleted.id },
        data: { deletedAt: new Date() },
      })
      await seedBioLink(other.id, user.id)

      const list = expectOk(
        await BioLinkRepository.listByWorkspace(workspace.id),
      )
      const count = expectOk(
        await BioLinkRepository.countByWorkspace(workspace.id),
      )

      expect(list.map((b) => b.id)).toEqual([kept.id])
      expect(count).toBe(1)
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.bioLink, 'findMany').mockRejectedValueOnce(new Error('x'))
      vi.spyOn(prisma.bioLink, 'count').mockRejectedValueOnce(new Error('x'))

      expectErr(await BioLinkRepository.listByWorkspace('w'), 'DATABASE_ERROR')
      expectErr(await BioLinkRepository.countByWorkspace('w'), 'DATABASE_ERROR')
    })
  })

  describe('findById()', () => {
    it('should find a page in its workspace', async () => {
      const { workspace, user } = await seedBase()
      const bio = await seedBioLink(workspace.id, user.id)

      const found = expectOk(
        await BioLinkRepository.findById(bio.id, workspace.id),
      )

      expect(found.id).toBe(bio.id)
    })

    it('should return BIO_LINK_NOT_FOUND for another workspace or a deleted page', async () => {
      const { workspace, user } = await seedBase()
      const other = await seedWorkspace()
      const bio = await seedBioLink(workspace.id, user.id)
      const deleted = await seedBioLink(workspace.id, user.id)
      await prisma.bioLink.update({
        where: { id: deleted.id },
        data: { deletedAt: new Date() },
      })

      expectErr(
        await BioLinkRepository.findById(bio.id, other.id),
        'BIO_LINK_NOT_FOUND',
      )
      expectErr(
        await BioLinkRepository.findById(deleted.id, workspace.id),
        'BIO_LINK_NOT_FOUND',
      )
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.bioLink, 'findFirst').mockRejectedValueOnce(
        new Error('x'),
      )

      expectErr(await BioLinkRepository.findById('i', 'w'), 'DATABASE_ERROR')
    })
  })

  describe('findPublishedBySlug()', () => {
    it('should find only published pages', async () => {
      const { workspace, user } = await seedBase()
      const bio = await seedBioLink(workspace.id, user.id, 'publica')
      await seedBioLink(workspace.id, user.id, 'rascunho')
      await prisma.bioLink.update({
        where: { id: bio.id },
        data: { status: 'PUBLISHED' },
      })

      const found = expectOk(
        await BioLinkRepository.findPublishedBySlug('publica'),
      )

      expect(found.id).toBe(bio.id)
      expectErr(
        await BioLinkRepository.findPublishedBySlug('rascunho'),
        'BIO_LINK_NOT_FOUND',
      )
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.bioLink, 'findFirst').mockRejectedValueOnce(
        new Error('x'),
      )

      expectErr(
        await BioLinkRepository.findPublishedBySlug('s'),
        'DATABASE_ERROR',
      )
    })
  })

  describe('isSlugTaken()', () => {
    it('should report a taken slug unless it belongs to the excepted page', async () => {
      const { workspace, user } = await seedBase()
      const bio = await seedBioLink(workspace.id, user.id, 'ocupado')

      expect(expectOk(await BioLinkRepository.isSlugTaken('ocupado'))).toBe(
        true,
      )
      expect(
        expectOk(await BioLinkRepository.isSlugTaken('ocupado', bio.id)),
      ).toBe(false)
      expect(expectOk(await BioLinkRepository.isSlugTaken('livre'))).toBe(false)
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.bioLink, 'findUnique').mockRejectedValueOnce(
        new Error('x'),
      )

      expectErr(await BioLinkRepository.isSlugTaken('s'), 'DATABASE_ERROR')
    })
  })

  describe('update()', () => {
    it('should update a page of the workspace', async () => {
      const { workspace, user } = await seedBase()
      const bio = await seedBioLink(workspace.id, user.id)

      const updated = expectOk(
        await BioLinkRepository.update(bio.id, workspace.id, {
          name: 'Novo nome',
        }),
      )

      expect(updated.name).toBe('Novo nome')
    })

    it('should return BIO_LINK_NOT_FOUND for another workspace', async () => {
      const { workspace, user } = await seedBase()
      const other = await seedWorkspace()
      const bio = await seedBioLink(workspace.id, user.id)

      expectErr(
        await BioLinkRepository.update(bio.id, other.id, { name: 'x' }),
        'BIO_LINK_NOT_FOUND',
      )
    })

    it('should return BIO_LINK_SLUG_TAKEN when the slug collides', async () => {
      const { workspace, user } = await seedBase()
      await seedBioLink(workspace.id, user.id, 'um')
      const second = await seedBioLink(workspace.id, user.id, 'dois')

      const result = await BioLinkRepository.update(second.id, workspace.id, {
        slug: 'um',
      })

      expectErr(result, 'BIO_LINK_SLUG_TAKEN')
    })

    it('should return DATABASE_ERROR for any other failure', async () => {
      vi.spyOn(prisma.bioLink, 'findFirst').mockRejectedValueOnce(
        new Error('x'),
      )

      expectErr(
        await BioLinkRepository.update('i', 'w', { name: 'x' }),
        'DATABASE_ERROR',
      )
    })
  })

  describe('remove()', () => {
    it('should hard delete the page and its events', async () => {
      const { workspace, user } = await seedBase()
      const bio = await seedBioLink(workspace.id, user.id)
      await BioLinkEventRepository.record({
        bioLinkId: bio.id,
        kind: 'VIEW',
        visitorHash: 'h1',
      })

      const removed = expectOk(
        await BioLinkRepository.remove(bio.id, workspace.id),
      )

      expect(removed.id).toBe(bio.id)
      expect(await prisma.bioLink.count()).toBe(0)
      expect(await prisma.bioLinkEvent.count()).toBe(0)
    })

    it('should return BIO_LINK_NOT_FOUND for another workspace', async () => {
      const { workspace, user } = await seedBase()
      const other = await seedWorkspace()
      const bio = await seedBioLink(workspace.id, user.id)

      expectErr(
        await BioLinkRepository.remove(bio.id, other.id),
        'BIO_LINK_NOT_FOUND',
      )
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.bioLink, 'findFirst').mockRejectedValueOnce(
        new Error('x'),
      )

      expectErr(await BioLinkRepository.remove('i', 'w'), 'DATABASE_ERROR')
    })
  })
})

describe('BioLinkEventRepository', () => {
  const start = new Date('2026-10-05T00:00:00.000Z')
  const end = new Date('2026-10-07T00:00:00.000Z')
  const invalidDate = new Date(Number.NaN)

  async function seedEvents() {
    const { workspace, user } = await seedBase()
    const bio = await seedBioLink(workspace.id, user.id)
    const window = {
      bioLinkId: bio.id,
      start,
      end,
      timezone: 'America/Sao_Paulo',
    }
    const create = (
      data: Partial<Prisma.BioLinkEventUncheckedCreateInput> & {
        createdAt: Date
      },
    ) =>
      prisma.bioLinkEvent.create({
        data: { bioLinkId: bio.id, kind: 'VIEW', visitorHash: 'h1', ...data },
      })
    return { workspace, user, bio, window, create }
  }

  describe('record()', () => {
    it('should store an event', async () => {
      const { bio } = await seedEvents()

      expectOk(
        await BioLinkEventRepository.record({
          bioLinkId: bio.id,
          kind: 'CLICK',
          linkId: 'b1',
          linkTitle: 'Site',
          visitorHash: 'h1',
        }),
      )

      expect(await prisma.bioLinkEvent.count()).toBe(1)
    })

    it('should return DATABASE_ERROR for an unknown page', async () => {
      const result = await BioLinkEventRepository.record({
        bioLinkId: 'nope',
        kind: 'VIEW',
        visitorHash: 'h1',
      })

      expectErr(result, 'DATABASE_ERROR')
    })
  })

  describe('totalsFor()', () => {
    it('should total views and clicks per page', async () => {
      const { bio, create } = await seedEvents()
      const when = new Date('2026-10-05T12:00:00.000Z')
      await create({ kind: 'VIEW', createdAt: when })
      await create({ kind: 'VIEW', createdAt: when })
      await create({ kind: 'CLICK', createdAt: when })

      const totals = expectOk(await BioLinkEventRepository.totalsFor([bio.id]))

      expect(totals.get(bio.id)).toEqual({ views: 2, clicks: 1 })
    })

    it('should leave pages without events out of the map', async () => {
      const { bio } = await seedEvents()

      const totals = expectOk(await BioLinkEventRepository.totalsFor([bio.id]))

      expect(totals.size).toBe(0)
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.bioLinkEvent, 'groupBy').mockRejectedValueOnce(
        new Error('x'),
      )

      expectErr(await BioLinkEventRepository.totalsFor([]), 'DATABASE_ERROR')
    })
  })

  describe('daily()', () => {
    it('should count events per local day and kind inside the window', async () => {
      const { window, create } = await seedEvents()
      await create({
        kind: 'VIEW',
        createdAt: new Date('2026-10-05T12:00:00.000Z'),
      })
      await create({
        kind: 'VIEW',
        createdAt: new Date('2026-10-05T13:00:00.000Z'),
      })
      await create({
        kind: 'CLICK',
        createdAt: new Date('2026-10-06T12:00:00.000Z'),
      })
      await create({
        kind: 'VIEW',
        createdAt: new Date('2026-10-10T12:00:00.000Z'),
      })

      const rows = expectOk(await BioLinkEventRepository.daily(window))

      expect(rows).toEqual([
        { day: '2026-10-05', kind: 'VIEW', count: 2 },
        { day: '2026-10-06', kind: 'CLICK', count: 1 },
      ])
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      const result = await BioLinkEventRepository.daily({
        bioLinkId: 'b',
        start: invalidDate,
        end,
        timezone: 'UTC',
      })

      expectErr(result, 'DATABASE_ERROR')
    })
  })

  describe('visitors()', () => {
    it('should count distinct visitor hashes among views only', async () => {
      const { window, create } = await seedEvents()
      const when = new Date('2026-10-05T12:00:00.000Z')
      await create({ kind: 'VIEW', visitorHash: 'a', createdAt: when })
      await create({ kind: 'VIEW', visitorHash: 'a', createdAt: when })
      await create({ kind: 'VIEW', visitorHash: 'b', createdAt: when })
      await create({ kind: 'CLICK', visitorHash: 'c', createdAt: when })

      const count = expectOk(await BioLinkEventRepository.visitors(window))

      expect(count).toBe(2)
    })

    it('should return zero without events', async () => {
      const { window } = await seedEvents()

      expect(expectOk(await BioLinkEventRepository.visitors(window))).toBe(0)
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      const result = await BioLinkEventRepository.visitors({
        bioLinkId: 'b',
        start: invalidDate,
        end,
        timezone: 'UTC',
      })

      expectErr(result, 'DATABASE_ERROR')
    })
  })

  describe('breakdown()', () => {
    it('should group views by the chosen column, biggest first', async () => {
      const { window, create } = await seedEvents()
      const when = new Date('2026-10-05T12:00:00.000Z')
      await create({ referrer: 'instagram.com', createdAt: when })
      await create({ referrer: 'instagram.com', createdAt: when })
      await create({ referrer: null, createdAt: when })
      await create({ kind: 'CLICK', referrer: 'x.com', createdAt: when })

      const rows = expectOk(
        await BioLinkEventRepository.breakdown(window, 'referrer'),
      )

      expect(rows).toEqual([
        { key: 'instagram.com', count: 2 },
        { key: null, count: 1 },
      ])
    })

    it('should honor each column and the take limit', async () => {
      const { window, create } = await seedEvents()
      const when = new Date('2026-10-05T12:00:00.000Z')
      await create({
        utmSource: 'a',
        country: 'BR',
        device: 'mobile',
        createdAt: when,
      })
      await create({
        utmSource: 'b',
        country: 'US',
        device: 'desktop',
        createdAt: when,
      })

      const utm = expectOk(
        await BioLinkEventRepository.breakdown(window, 'utmSource', 1),
      )
      const country = expectOk(
        await BioLinkEventRepository.breakdown(window, 'country'),
      )
      const device = expectOk(
        await BioLinkEventRepository.breakdown(window, 'device'),
      )

      expect(utm).toHaveLength(1)
      expect(country.map((r) => r.key).sort()).toEqual(['BR', 'US'])
      expect(device.map((r) => r.key).sort()).toEqual(['desktop', 'mobile'])
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      const result = await BioLinkEventRepository.breakdown(
        { bioLinkId: 'b', start: invalidDate, end, timezone: 'UTC' },
        'device',
      )

      expectErr(result, 'DATABASE_ERROR')
    })
  })

  describe('clicksByLink()', () => {
    it('should rank clicks per link and ignore views and link-less clicks', async () => {
      const { window, create } = await seedEvents()
      const when = new Date('2026-10-05T12:00:00.000Z')
      await create({
        kind: 'CLICK',
        linkId: 'b1',
        linkTitle: 'Site',
        createdAt: when,
      })
      await create({
        kind: 'CLICK',
        linkId: 'b2',
        linkTitle: 'Loja',
        createdAt: when,
      })
      await create({
        kind: 'CLICK',
        linkId: 'b2',
        linkTitle: 'Loja',
        createdAt: when,
      })
      await create({ kind: 'CLICK', linkId: null, createdAt: when })
      await create({ kind: 'VIEW', linkId: 'b1', createdAt: when })

      const rows = expectOk(await BioLinkEventRepository.clicksByLink(window))

      expect(rows).toEqual([
        { linkId: 'b2', linkTitle: 'Loja', count: 2 },
        { linkId: 'b1', linkTitle: 'Site', count: 1 },
      ])
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      const result = await BioLinkEventRepository.clicksByLink({
        bioLinkId: 'b',
        start: invalidDate,
        end,
        timezone: 'UTC',
      })

      expectErr(result, 'DATABASE_ERROR')
    })
  })
})

describe('BioLinkLookupRepository', () => {
  describe('whatsappLines()', () => {
    it('should list only connected communication lines of the workspace', async () => {
      const { workspace, user } = await seedBase()
      const other = await seedWorkspace()
      const connected = await prisma.whatsAppConnection.create({
        data: {
          workspaceId: workspace.id,
          provider: 'ZAPI',
          label: 'Vendas',
          phoneNumber: '5511999990001',
          zapiInstanceId: `bio-instance-${Date.now()}-1`,
          encryptedZapiToken: 'enc:token',
          createdById: user.id,
          status: 'CONNECTED',
        },
      })
      await prisma.whatsAppConnection.create({
        data: {
          workspaceId: workspace.id,
          provider: 'ZAPI',
          label: 'Desconectada',
          phoneNumber: '5511999990002',
          zapiInstanceId: `bio-instance-${Date.now()}-2`,
          encryptedZapiToken: 'enc:token',
          createdById: user.id,
        },
      })
      await prisma.whatsAppConnection.create({
        data: {
          workspaceId: other.id,
          provider: 'ZAPI',
          label: 'Alheia',
          phoneNumber: '5511999990003',
          zapiInstanceId: `bio-instance-${Date.now()}-3`,
          encryptedZapiToken: 'enc:token',
          createdById: user.id,
          status: 'CONNECTED',
        },
      })

      const lines = expectOk(
        await BioLinkLookupRepository.whatsappLines(workspace.id),
      )

      expect(lines).toEqual([
        { id: connected.id, label: 'Vendas', phone: '5511999990001' },
      ])
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.whatsAppConnection, 'findMany').mockRejectedValueOnce(
        new Error('x'),
      )

      expectErr(
        await BioLinkLookupRepository.whatsappLines('w'),
        'DATABASE_ERROR',
      )
    })
  })

  describe('publishedSites()', () => {
    it('should list published, non-deleted sites by name', async () => {
      const { workspace, user } = await seedBase()
      await seedSite(workspace.id, user.id, {
        name: 'B',
        slug: 'site-b',
        status: 'PUBLISHED',
      })
      await seedSite(workspace.id, user.id, {
        name: 'A',
        slug: 'site-a',
        status: 'PUBLISHED',
      })
      await seedSite(workspace.id, user.id, {
        name: 'Draft',
        slug: 'site-d',
        status: 'DRAFT',
      })
      await seedSite(workspace.id, user.id, {
        name: 'Gone',
        slug: 'site-g',
        status: 'PUBLISHED',
        deletedAt: new Date(),
      })

      const sites = expectOk(
        await BioLinkLookupRepository.publishedSites(workspace.id),
      )

      expect(sites.map((s) => s.name)).toEqual(['A', 'B'])
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.site, 'findMany').mockRejectedValueOnce(new Error('x'))

      expectErr(
        await BioLinkLookupRepository.publishedSites('w'),
        'DATABASE_ERROR',
      )
    })
  })

  describe('publishedForms()', () => {
    it('should list published, non-deleted forms by name', async () => {
      const { workspace, user } = await seedBase()
      await seedCrmForm(workspace.id, user.id, {
        name: 'B',
        status: 'PUBLISHED',
      })
      await seedCrmForm(workspace.id, user.id, {
        name: 'A',
        status: 'PUBLISHED',
      })
      await seedCrmForm(workspace.id, user.id, {
        name: 'Draft',
        status: 'DRAFT',
      })
      await seedCrmForm(workspace.id, user.id, {
        name: 'Gone',
        status: 'PUBLISHED',
        deletedAt: new Date(),
      })

      const forms = expectOk(
        await BioLinkLookupRepository.publishedForms(workspace.id),
      )

      expect(forms.map((f) => f.name)).toEqual(['A', 'B'])
      expect(forms[0].publicToken).toEqual(expect.any(String))
    })

    it('should return DATABASE_ERROR when the database fails', async () => {
      vi.spyOn(prisma.crmForm, 'findMany').mockRejectedValueOnce(new Error('x'))

      expectErr(
        await BioLinkLookupRepository.publishedForms('w'),
        'DATABASE_ERROR',
      )
    })
  })
})
