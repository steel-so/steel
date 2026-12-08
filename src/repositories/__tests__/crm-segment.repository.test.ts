import { describe, expect, it } from 'vitest'
import { seedCrmCampaign } from '@/src/__tests__/factories/crm-campaign.factory'
import { seedCrmCompany } from '@/src/__tests__/factories/crm-company.factory'
import { seedCrmCustomFieldDefinition } from '@/src/__tests__/factories/crm-custom-field.factory'
import { seedCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { seedCrmPerson } from '@/src/__tests__/factories/crm-person.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import type {
  CrmSegmentCondition,
  CrmSegmentDefinition,
} from '@/src/schemas/crm-segment.schema'
import { CrmSegmentRepository as Repo } from '../crm-segment.repository'

async function seedBase() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  return { workspace, user }
}

function def(
  conditions: CrmSegmentCondition[],
  match: 'ALL' | 'ANY' = 'ALL',
  groups: CrmSegmentDefinition['groups'] = [],
): CrmSegmentDefinition {
  return { match, conditions, groups }
}

const EMPTY = def([])

async function create(
  workspaceId: string,
  userId: string,
  name = 'Segmento',
  target: 'PERSON' | 'LEAD' | 'COMPANY' = 'PERSON',
) {
  return expectOk(
    await Repo.create({
      workspaceId,
      name,
      description: null,
      target,
      definition: EMPTY,
      createdById: userId,
    }),
  )
}

describe('CrmSegmentRepository', () => {
  describe('CRUD', () => {
    it('should create, find, list, count and delete segments', async () => {
      const { workspace, user } = await seedBase()
      const b = await create(workspace.id, user.id, 'B')
      const a = await create(workspace.id, user.id, 'A')
      const other = await seedWorkspace()
      await create(other.id, user.id, 'A')

      expect(expectOk(await Repo.list(workspace.id)).map((s) => s.id)).toEqual([
        a.id,
        b.id,
      ])
      expect(expectOk(await Repo.count(workspace.id))).toBe(2)
      expect(expectOk(await Repo.findById(workspace.id, a.id))?.name).toBe('A')
      expect(expectOk(await Repo.findById(other.id, a.id))).toBeNull()
      expect(
        expectOk(await Repo.findManyByIds(workspace.id, [a.id, b.id])),
      ).toHaveLength(2)
      expect(expectOk(await Repo.findManyByIds(workspace.id, []))).toEqual([])

      expectOk(await Repo.delete(a.id))
      expect(expectOk(await Repo.count(workspace.id))).toBe(1)
      expect((await Repo.delete(a.id)).ok).toBe(false)
    })

    it('should return CRM_SEGMENT_NAME_TAKEN on duplicate names', async () => {
      const { workspace, user } = await seedBase()
      await create(workspace.id, user.id, 'Dup')
      const other = await create(workspace.id, user.id, 'Other')
      expectErr(
        await Repo.create({
          workspaceId: workspace.id,
          name: 'Dup',
          description: null,
          target: 'PERSON',
          definition: EMPTY,
          createdById: user.id,
        }),
        'CRM_SEGMENT_NAME_TAKEN',
      )
      expectErr(
        await Repo.update(other.id, { name: 'Dup', updatedById: user.id }),
        'CRM_SEGMENT_NAME_TAKEN',
      )
    })

    it('should update a segment and fail for a missing one', async () => {
      const { workspace, user } = await seedBase()
      const segment = await create(workspace.id, user.id)
      const updated = expectOk(
        await Repo.update(segment.id, {
          name: 'Novo',
          description: 'desc',
          target: 'LEAD',
          definition: EMPTY,
          updatedById: user.id,
        }),
      )
      expect(updated).toMatchObject({
        name: 'Novo',
        description: 'desc',
        target: 'LEAD',
      })
      expect((await Repo.update('missing', { updatedById: user.id })).ok).toBe(
        false,
      )
    })
  })

  describe('contacts()', () => {
    it('should page through every person when there are no rules', async () => {
      const { workspace, user } = await seedBase()
      await seedCrmPerson(workspace.id, user.id, {
        name: 'Ana',
        emails: ['ana@example.com'],
        phones: ['111'],
      })
      await seedCrmPerson(workspace.id, user.id, { name: 'Bia' })
      const other = await seedWorkspace()
      await seedCrmPerson(other.id, user.id)

      const all = expectOk(
        await Repo.contacts(workspace.id, 'PERSON', EMPTY, 0, 10),
      )
      expect(all.total).toBe(2)
      const ana = all.items.find((i) => i.name === 'Ana')
      expect(ana).toMatchObject({ email: 'ana@example.com', phone: '111' })
      expect(all.items.find((i) => i.name === 'Bia')).toMatchObject({
        email: null,
        phone: null,
      })

      const page = expectOk(
        await Repo.contacts(workspace.id, 'PERSON', EMPTY, 1, 1),
      )
      expect(page.total).toBe(2)
      expect(page.items).toHaveLength(1)
    })

    it('should resolve leads and companies', async () => {
      const { workspace, user } = await seedBase()
      await seedCrmLead(workspace.id, user.id, { name: 'Lead Um' })
      await seedCrmLead(workspace.id, user.id, { name: 'Outro' })
      await seedCrmCompany(workspace.id, user.id, { name: 'Acme' })

      const leads = expectOk(
        await Repo.contacts(
          workspace.id,
          'LEAD',
          def([{ type: 'text', field: 'name', op: 'contains', value: 'um' }]),
          0,
          10,
        ),
      )
      expect(leads.items.map((i) => i.name)).toEqual(['Lead Um'])

      const companies = expectOk(
        await Repo.contacts(workspace.id, 'COMPANY', EMPTY, 0, 10),
      )
      expect(companies.items.map((i) => i.name)).toEqual(['Acme'])
    })

    it('should apply text, activity and engagement rules', async () => {
      const { workspace, user } = await seedBase()
      const ana = await seedCrmPerson(workspace.id, user.id, { name: 'Ana' })
      const bia = await seedCrmPerson(workspace.id, user.id, { name: 'Bia' })
      const company = await seedCrmCompany(workspace.id, user.id)
      await prisma.crmActivity.create({
        data: {
          workspaceId: workspace.id,
          action: 'create',
          entity: 'note',
          entityId: 'x',
          personId: ana.id,
        },
      })
      await prisma.crmActivity.create({
        data: {
          workspaceId: workspace.id,
          action: 'create',
          entity: 'note',
          entityId: 'y',
          companyId: company.id,
        },
      })
      const campaign = await seedCrmCampaign(workspace.id, user.id)
      await prisma.crmCampaignRecipient.create({
        data: {
          campaignId: campaign.id,
          workspaceId: workspace.id,
          name: 'Bia',
          email: 'bia@example.com',
          personId: bia.id,
          emailStatus: 'SENT',
          emailSentAt: new Date(),
          emailOpenedAt: new Date(),
        },
      })

      const names = async (
        target: 'PERSON' | 'COMPANY',
        conditions: CrmSegmentCondition[],
      ) =>
        expectOk(
          await Repo.contacts(workspace.id, target, def(conditions), 0, 10),
        ).items.map((i) => i.id)

      expect(
        await names('PERSON', [
          { type: 'activity', op: 'withinDays', days: 30 },
        ]),
      ).toEqual([ana.id])
      expect(
        await names('PERSON', [
          { type: 'activity', op: 'noneInDays', days: 30 },
        ]),
      ).toEqual([bia.id])
      expect(
        await names('COMPANY', [
          { type: 'activity', op: 'withinDays', days: 30 },
        ]),
      ).toEqual([company.id])
      for (const event of ['received', 'opened', 'clicked'] as const) {
        const ids = await names('PERSON', [
          { type: 'emailEngagement', event, op: 'any', days: 30 },
        ])
        expect(ids).toEqual(event === 'clicked' ? [] : [bia.id])
      }
    })

    it('should apply campaign, mailing list, custom field and consent rules', async () => {
      const { workspace, user } = await seedBase()
      const ana = await seedCrmPerson(workspace.id, user.id, {
        name: 'Ana',
        emails: ['ana@example.com'],
      })
      const bia = await seedCrmPerson(workspace.id, user.id, {
        name: 'Bia',
        emails: ['bia@example.com'],
      })
      const campaign = await seedCrmCampaign(workspace.id, user.id)
      await prisma.crmCampaignRecipient.create({
        data: {
          campaignId: campaign.id,
          workspaceId: workspace.id,
          name: 'Ana',
          email: 'ana@example.com',
          personId: ana.id,
          emailStatus: 'PENDING',
        },
      })
      await prisma.crmCampaignConversion.create({
        data: {
          campaignId: campaign.id,
          kind: 'FORM_SUBMISSION',
          sourceRef: 'ref-1',
          personId: bia.id,
        },
      })
      const list = await prisma.crmMailingList.create({
        data: {
          workspaceId: workspace.id,
          createdById: user.id,
          name: 'Lista',
        },
      })
      await prisma.crmMailingListMember.create({
        data: { mailingListId: list.id, email: 'BIA@example.com' },
      })
      await prisma.crmMailingListMember.create({
        data: { mailingListId: list.id, email: null, personId: ana.id },
      })
      const definition = await seedCrmCustomFieldDefinition(
        workspace.id,
        user.id,
        { entity: 'PERSON', key: 'nivel', label: 'Nível' },
      )
      await prisma.crmCustomFieldValue.create({
        data: { definitionId: definition.id, recordId: ana.id, value: 'ouro' },
      })
      await prisma.crmEmailOptOut.create({
        data: {
          workspaceId: workspace.id,
          email: 'bia@example.com',
          personId: bia.id,
          source: 'LINK',
        },
      })

      const ids = async (conditions: CrmSegmentCondition[]) =>
        expectOk(
          await Repo.contacts(workspace.id, 'PERSON', def(conditions), 0, 10),
        )
          .items.map((i) => i.id)
          .sort()
      const both = [ana.id, bia.id].sort()

      expect(
        await ids([{ type: 'campaign', op: 'in', campaignIds: [campaign.id] }]),
      ).toEqual(both)
      expect(
        await ids([
          { type: 'campaign', op: 'notIn', campaignIds: [campaign.id] },
        ]),
      ).toEqual([])
      expect(
        await ids([{ type: 'mailingList', op: 'in', listIds: [list.id] }]),
      ).toEqual(both)
      expect(
        await ids([
          {
            type: 'customField',
            definitionId: definition.id,
            op: 'equals',
            value: 'ouro',
          },
        ]),
      ).toEqual([ana.id])
      expect(
        await ids([
          { type: 'customField', definitionId: definition.id, op: 'isNotSet' },
        ]),
      ).toEqual([bia.id])
      expect(await ids([{ type: 'consent', value: 'emailOptedOut' }])).toEqual([
        bia.id,
      ])
      expect(await ids([{ type: 'consent', value: 'emailAllowed' }])).toEqual([
        ana.id,
      ])
    })

    it('should resolve custom fields for companies and groups with ANY', async () => {
      const { workspace, user } = await seedBase()
      const acme = await seedCrmCompany(workspace.id, user.id, { name: 'Acme' })
      await seedCrmCompany(workspace.id, user.id, { name: 'Beta' })
      const definition = await seedCrmCustomFieldDefinition(
        workspace.id,
        user.id,
        { entity: 'COMPANY', key: 'tier', label: 'Tier' },
      )
      await prisma.crmCustomFieldValue.create({
        data: { definitionId: definition.id, recordId: acme.id, value: 'A' },
      })

      const result = expectOk(
        await Repo.contacts(
          workspace.id,
          'COMPANY',
          def(
            [
              {
                type: 'customField',
                definitionId: definition.id,
                op: 'isSet',
              },
            ],
            'ANY',
            [
              {
                match: 'ALL',
                conditions: [
                  { type: 'text', field: 'name', op: 'equals', value: 'Beta' },
                ],
              },
            ],
          ),
          0,
          10,
        ),
      )
      expect(result.total).toBe(2)
    })
  })

  describe('candidates()', () => {
    it('should return person, lead and company candidates', async () => {
      const { workspace, user } = await seedBase()
      const person = await seedCrmPerson(workspace.id, user.id, {
        name: 'Ana',
        emails: ['ana@example.com'],
        phones: ['111'],
      })
      const lead = await prisma.crmLead.create({
        data: {
          name: 'Lead',
          workspaceId: workspace.id,
          createdById: user.id,
          convertedPersonId: person.id,
          emails: ['lead@example.com'],
        },
      })
      await prisma.crmCompany.create({
        data: {
          name: 'Acme',
          workspaceId: workspace.id,
          createdById: user.id,
          emails: ['c@acme.com'],
          phones: ['222'],
        },
      })

      expect(
        expectOk(await Repo.candidates(workspace.id, 'PERSON', EMPTY)),
      ).toEqual([
        {
          personId: person.id,
          name: 'Ana',
          email: 'ana@example.com',
          phone: '111',
        },
      ])
      expect(
        expectOk(await Repo.candidates(workspace.id, 'LEAD', EMPTY, 5)),
      ).toEqual([
        {
          personId: person.id,
          leadId: lead.id,
          name: 'Lead',
          email: 'lead@example.com',
          phone: null,
        },
      ])
      expect(
        expectOk(await Repo.candidates(workspace.id, 'COMPANY', EMPTY)),
      ).toEqual([{ name: 'Acme', email: 'c@acme.com', phone: '222' }])
    })
  })

  describe('options()', () => {
    it('should list campaigns, mailing lists and custom fields of the workspace', async () => {
      const { workspace, user } = await seedBase()
      const campaign = await seedCrmCampaign(workspace.id, user.id, {
        name: 'Camp',
      })
      await seedCrmCampaign(workspace.id, user.id, { deletedAt: new Date() })
      await prisma.crmMailingList.create({
        data: {
          workspaceId: workspace.id,
          createdById: user.id,
          name: 'Lista',
        },
      })
      await prisma.crmMailingList.create({
        data: {
          workspaceId: workspace.id,
          createdById: user.id,
          name: 'Arquivada',
          archivedAt: new Date(),
        },
      })
      await seedCrmCustomFieldDefinition(workspace.id, user.id, {
        entity: 'COMPANY',
        key: 'k1',
        label: 'Porte',
      })
      await seedCrmCustomFieldDefinition(workspace.id, user.id, {
        entity: 'PERSON',
        key: 'k2',
        label: 'Nível',
      })
      await seedCrmCustomFieldDefinition(workspace.id, user.id, {
        entity: 'OPPORTUNITY',
        key: 'k3',
        label: 'Ignorado',
      })

      const options = expectOk(await Repo.options(workspace.id))
      expect(options.campaigns).toEqual([{ id: campaign.id, name: 'Camp' }])
      expect(options.mailingLists.map((l) => l.name)).toEqual(['Lista'])
      expect(
        options.customFields.map((f) => [f.label, f.entity]).sort(),
      ).toEqual([
        ['Nível', 'PERSON'],
        ['Porte', 'COMPANY'],
      ])
    })
  })
})
