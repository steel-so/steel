import { createId } from '@paralleldrive/cuid2'
import { describe, expect, it } from 'vitest'
import { seedCrmCampaign } from '@/src/__tests__/factories/crm-campaign.factory'
import {
  seedCrmEmailCampaign,
  seedCrmEmailCampaignRecipient,
  seedCrmMailingList,
  seedCrmMailingListMember,
} from '@/src/__tests__/factories/crm-email-marketing.factory'
import {
  seedCrmLead,
  seedCrmLeadProposalPresentation,
} from '@/src/__tests__/factories/crm-lead.factory'
import { seedCrmPerson } from '@/src/__tests__/factories/crm-person.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import {
  buildMemberWhere,
  CrmMailingListRepository as Lists,
  CrmMailingListMemberRepository as Members,
} from '../crm-mailing-list.repository'

async function seedBase() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  const list = await seedCrmMailingList(workspace.id, user.id)
  return { workspace, user, list }
}

describe('CrmMailingListRepository (extras)', () => {
  it('should filter lists by archive mode and minimum rating', async () => {
    const { workspace, user, list } = await seedBase()
    const archived = await seedCrmMailingList(workspace.id, user.id, {
      archivedAt: new Date(),
      rating: 9,
    })
    const rated = await seedCrmMailingList(workspace.id, user.id, { rating: 8 })

    const ids = async (options: Parameters<typeof Lists.listByWorkspace>[1]) =>
      expectOk(await Lists.listByWorkspace(workspace.id, options))
        .map((l) => l.id)
        .sort()

    expect(await ids({})).toEqual([list.id, rated.id].sort())
    expect(await ids({ archived: 'only' })).toEqual([archived.id])
    expect(await ids({ archived: 'include' })).toHaveLength(3)
    expect(await ids({ archived: 'include', minRating: 8 })).toEqual(
      [archived.id, rated.id].sort(),
    )
    expect(await ids({ minRating: 0 })).toEqual([rated.id])
  })

  it('should duplicate a list with and without members', async () => {
    const { workspace, user, list } = await seedBase()
    await seedCrmMailingListMember(list.id, { email: 'a@acme.com' })
    await seedCrmMailingListMember(list.id, { email: 'b@acme.com' })

    const withMembers = expectOk(
      await Lists.duplicate(list, {
        name: 'Cópia',
        createdById: user.id,
        includeMembers: true,
      }),
    )
    expect(withMembers._count.members).toBe(2)
    expect(withMembers.name).toBe('Cópia')
    expect(withMembers.workspaceId).toBe(workspace.id)

    const without = expectOk(
      await Lists.duplicate(list, {
        name: 'Vazia',
        createdById: user.id,
        includeMembers: false,
      }),
    )
    expect(without._count.members).toBe(0)
    expect(
      await prisma.crmMailingListMember.count({
        where: { mailingListId: list.id },
      }),
    ).toBe(2)
  })

  it('should return a db error when duplicating with an unknown creator', async () => {
    const { list } = await seedBase()
    expect(
      (
        await Lists.duplicate(list, {
          name: 'X',
          createdById: 'missing',
          includeMembers: false,
        })
      ).ok,
    ).toBe(false)
  })
})

describe('buildMemberWhere()', () => {
  it('should build only the list scope without a filter', () => {
    expect(buildMemberWhere('l1')).toEqual({ mailingListId: 'l1' })
  })
})

describe('CrmMailingListMemberRepository (extras)', () => {
  it('should filter members by every attribute', async () => {
    const { list } = await seedBase()
    const hot = await seedCrmMailingListMember(list.id, {
      email: 'hot@acme.com',
      name: 'Heitor',
      company: 'Acme Corp',
      city: 'São Paulo',
      state: 'SP',
      origin: 'Feira',
      temperature: 'HOT',
      leadStage: 'RECEIVED',
      status: 'ACTIVE',
    })
    const cold = await seedCrmMailingListMember(list.id, {
      email: 'cold@beta.com',
      name: 'Carla',
      company: 'Beta',
      city: 'Recife',
      state: 'PE',
      origin: 'Site',
      temperature: 'COLD',
      status: 'BLOCKED',
    })

    const ids = async (filter: Parameters<typeof Members.listByList>[1]) =>
      expectOk(await Members.listByList(list.id, filter))
        .map((m) => m.id)
        .sort()
    const both = [hot.id, cold.id].sort()

    expect(await ids({})).toEqual(both)
    expect(await ids({ status: 'BLOCKED' })).toEqual([cold.id])
    expect(await ids({ temperature: 'HOT' })).toEqual([hot.id])
    expect(await ids({ leadStage: 'RECEIVED' })).toEqual([hot.id])
    expect(await ids({ company: 'acme' })).toEqual([hot.id])
    expect(await ids({ origin: 'site' })).toEqual([cold.id])
    expect(await ids({ location: 'São Paulo - SP' })).toEqual([hot.id])
    expect(await ids({ location: 'Recife' })).toEqual([cold.id])
    expect(await ids({ location: 'pe' })).toEqual([cold.id])
    expect(await ids({ q: 'HEITOR' })).toEqual([hot.id])
    expect(await ids({ q: 'beta.com' })).toEqual([cold.id])
    expect(await ids({ q: 'nada' })).toEqual([])
  })

  it('should find a member by id inside its list only', async () => {
    const { list, workspace, user } = await seedBase()
    const other = await seedCrmMailingList(workspace.id, user.id)
    const member = await seedCrmMailingListMember(list.id)

    expect(expectOk(await Members.findById(member.id, list.id)).id).toBe(
      member.id,
    )
    expectErr(await Members.findById(member.id, other.id), 'RESOURCE_NOT_FOUND')
  })

  it('should update, remove and bulk add members skipping duplicates', async () => {
    const { list } = await seedBase()
    const member = await seedCrmMailingListMember(list.id)

    const updated = expectOk(
      await Members.update(member.id, {
        name: 'Novo',
        status: 'INACTIVE',
        temperature: 'WARM',
      }),
    )
    expect(updated).toMatchObject({ name: 'Novo', status: 'INACTIVE' })
    expect((await Members.update('missing', { name: 'x' })).ok).toBe(false)

    expect(expectOk(await Members.addMany(list.id, []))).toBe(0)
    expect(
      expectOk(
        await Members.addMany(list.id, [
          { email: 'one@acme.com' },
          { email: 'two@acme.com', status: 'ACTIVE' },
          { email: member.email ?? '' },
        ]),
      ),
    ).toBe(2)

    expectOk(await Members.remove(member.id))
    expect((await Members.remove(member.id)).ok).toBe(false)
  })

  it('should return distinct facets and status counts', async () => {
    const { list } = await seedBase()
    expect(expectOk(await Members.facets(list.id))).toEqual({
      companies: [],
      locations: [],
      origins: [],
      counts: { ACTIVE: 0, INACTIVE: 0, BLOCKED: 0 },
    })
    await seedCrmMailingListMember(list.id, {
      email: 'a@x.com',
      company: 'Beta',
      city: 'Recife',
      state: 'PE',
      origin: 'Site',
    })
    await seedCrmMailingListMember(list.id, {
      email: 'b@x.com',
      company: 'Acme',
      city: 'Recife',
      state: 'PE',
      origin: 'Site',
      status: 'INACTIVE',
    })
    await seedCrmMailingListMember(list.id, {
      email: 'c@x.com',
      city: 'Natal',
      status: 'BLOCKED',
    })
    await seedCrmMailingListMember(list.id, { email: 'd@x.com', state: 'RJ' })

    const facets = expectOk(await Members.facets(list.id))
    expect(facets.companies).toEqual(['Acme', 'Beta'])
    expect(facets.locations).toEqual(['Natal', 'Recife - PE', 'RJ'])
    expect(facets.origins).toEqual(['Site'])
    expect(facets.counts).toEqual({ ACTIVE: 2, INACTIVE: 1, BLOCKED: 1 })
  })

  it('should count sent and read campaigns per e-mail and person', async () => {
    const { workspace, user, list } = await seedBase()
    const person = await seedCrmPerson(workspace.id, user.id)
    const campaign = await seedCrmCampaign(workspace.id, user.id)
    await prisma.crmCampaignRecipient.createMany({
      data: [
        {
          campaignId: campaign.id,
          workspaceId: workspace.id,
          name: 'Ana',
          email: 'Ana@Example.com',
          personId: person.id,
          emailSentAt: new Date(),
          emailOpenedAt: new Date(),
        },
        {
          campaignId: campaign.id,
          workspaceId: workspace.id,
          name: 'Ana2',
          email: 'ana@example.com',
          emailSentAt: new Date(),
        },
        {
          campaignId: campaign.id,
          workspaceId: workspace.id,
          name: 'Nunca',
          email: 'never@example.com',
        },
      ],
    })
    const legacyCampaign = await seedCrmEmailCampaign(workspace.id, user.id)
    await seedCrmEmailCampaignRecipient(legacyCampaign.id, {
      email: 'ana@example.com',
      status: 'SENT',
    })
    await seedCrmEmailCampaignRecipient(legacyCampaign.id, {
      email: 'ana@example.com',
      status: 'FAILED',
    })
    void list

    expect(
      expectOk(await Members.campaignStats(workspace.id, [])).byEmail.size,
    ).toBe(0)

    const stats = expectOk(
      await Members.campaignStats(workspace.id, [
        { email: 'Ana@Example.com', personId: person.id },
        { email: null, personId: null },
      ]),
    )
    expect(stats.byEmail.get('ana@example.com')).toEqual({ sent: 3, read: 1 })
    expect(stats.byPerson.get(person.id)).toEqual({ sent: 1, read: 1 })

    const onlyPerson = expectOk(
      await Members.campaignStats(workspace.id, [
        { email: null, personId: person.id },
      ]),
    )
    expect(onlyPerson.byPerson.get(person.id)).toEqual({ sent: 1, read: 1 })
  })

  it('should find people and open leads by e-mail or person id', async () => {
    const { workspace, user } = await seedBase()
    const person = await seedCrmPerson(workspace.id, user.id, {
      emails: ['ana@example.com'],
    })
    const byId = await seedCrmPerson(workspace.id, user.id)
    await seedCrmPerson(workspace.id, user.id, {
      emails: ['ana@example.com'],
      deletedAt: new Date(),
    })
    const openLead = await prisma.crmLead.create({
      data: {
        name: 'Lead',
        workspaceId: workspace.id,
        createdById: user.id,
        emails: ['ana@example.com'],
      },
    })
    await prisma.crmLead.create({
      data: {
        name: 'Ganho',
        workspaceId: workspace.id,
        createdById: user.id,
        emails: ['ana@example.com'],
        stage: 'WON',
      },
    })
    const converted = await prisma.crmLead.create({
      data: {
        name: 'Convertido',
        workspaceId: workspace.id,
        createdById: user.id,
        convertedPersonId: byId.id,
      },
    })

    const byEmail = expectOk(
      await Members.findContactsByEmail(workspace.id, 'Ana@Example.com', null),
    )
    expect(byEmail.personIds).toEqual([person.id])
    expect(byEmail.leadIds).toEqual([openLead.id])

    const byPersonId = expectOk(
      await Members.findContactsByEmail(workspace.id, null, byId.id),
    )
    expect(byPersonId.personIds).toEqual([byId.id])
    expect(byPersonId.leadIds).toEqual([converted.id])
  })

  it('should snapshot leads with the temperature of the latest presentation', async () => {
    const { workspace, user } = await seedBase()
    expect(expectOk(await Members.findLeadSnapshots(workspace.id, []))).toEqual(
      [],
    )

    const hot = await prisma.crmLead.create({
      data: {
        name: 'Quente',
        workspaceId: workspace.id,
        createdById: user.id,
        emails: ['q@x.com'],
        phones: ['999'],
        company: 'Acme',
        city: 'Recife',
        state: 'PE',
        source: 'Feira',
      },
    })
    const plain = await seedCrmLead(workspace.id, user.id, { name: 'Simples' })
    await seedCrmLead(workspace.id, user.id, {
      name: 'Apagado',
      deletedAt: new Date(),
    })
    await seedCrmLeadProposalPresentation(hot.id, createId(), user.id, {
      interestLevel: 'LOW',
      presentedAt: new Date('2026-01-01T00:00:00.000Z'),
    })
    await new Promise((resolve) => setTimeout(resolve, 5))
    await seedCrmLeadProposalPresentation(hot.id, createId(), user.id, {
      interestLevel: 'VERY_HIGH',
    })

    const snapshots = expectOk(
      await Members.findLeadSnapshots(workspace.id, [hot.id, plain.id]),
    )
    const byId = new Map(snapshots.map((s) => [s.leadId, s]))
    expect(snapshots).toHaveLength(2)
    expect(byId.get(hot.id)).toMatchObject({
      name: 'Quente',
      email: 'q@x.com',
      phone: '999',
      company: 'Acme',
      origin: 'Feira',
      temperature: 'HOT',
    })
    expect(byId.get(plain.id)).toMatchObject({
      email: null,
      phone: null,
      temperature: null,
      leadStage: 'RECEIVED',
    })
  })
})
