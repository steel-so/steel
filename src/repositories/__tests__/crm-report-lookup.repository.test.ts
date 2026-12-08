import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedCrmCampaign } from '@/src/__tests__/factories/crm-campaign.factory'
import { seedCrmProduct } from '@/src/__tests__/factories/crm-product.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWhatsAppTeam } from '@/src/__tests__/factories/whatsapp-team.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmReportLookupRepository } from '../crm-report-lookup.repository'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('CrmReportLookupRepository', () => {
  it('should resolve names for campaigns, teams and products, and skip empty id lists', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const campaign = await seedCrmCampaign(workspace.id, user.id, {
      name: 'Camp',
    })
    const team = await seedWhatsAppTeam({
      workspaceId: workspace.id,
      name: 'Time',
    })
    const product = await seedCrmProduct(workspace.id, user.id, {
      name: 'Prod',
    })

    expect(
      expectOk(await CrmReportLookupRepository.names(workspace.id, {})),
    ).toEqual({})
    expect(
      expectOk(
        await CrmReportLookupRepository.names(workspace.id, {
          campaignIds: [campaign.id],
          teamIds: [team.id],
          productIds: [product.id],
        }),
      ),
    ).toEqual({
      [campaign.id]: 'Camp',
      [team.id]: 'Time',
      [product.id]: 'Prod',
    })
    expect(
      expectOk(
        await CrmReportLookupRepository.names(workspace.id, {
          campaignIds: [],
          teamIds: [team.id],
        }),
      ),
    ).toEqual({ [team.id]: 'Time' })
  })

  it('should build the filter options with merged, de-duplicated segments', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    await seedCrmCampaign(workspace.id, user.id, {
      name: 'Active',
      status: 'COMPLETED',
    })
    await seedCrmCampaign(workspace.id, user.id, {
      name: 'Draft',
      status: 'DRAFT',
    })
    await seedWhatsAppTeam({ workspaceId: workspace.id, name: 'Time' })
    await seedCrmProduct(workspace.id, user.id, { name: 'Prod' })
    await seedCrmProduct(workspace.id, user.id, {
      name: 'Gone',
      deletedAt: new Date(),
    })
    await prisma.crmLead.create({
      data: {
        name: 'L1',
        workspaceId: workspace.id,
        createdById: user.id,
        segment: 'Varejo',
      },
    })
    await prisma.crmLead.create({
      data: {
        name: 'L2',
        workspaceId: workspace.id,
        createdById: user.id,
        segment: 'Agro',
      },
    })
    await prisma.crmLead.create({
      data: { name: 'L3', workspaceId: workspace.id, createdById: user.id },
    })
    await prisma.crmSegment.create({
      data: {
        workspaceId: workspace.id,
        createdById: user.id,
        name: 'Varejo',
      },
    })

    const options = expectOk(
      await CrmReportLookupRepository.filterOptions(workspace.id),
    )

    expect(options.campaigns.map((c) => c.name)).toEqual(['Active'])
    expect(options.teams.map((t) => t.name)).toEqual(['Time'])
    expect(options.products.map((p) => p.name)).toEqual(['Prod'])
    expect(options.segments).toEqual(['Agro', 'Varejo'])
  })

  it('should return DATABASE_ERROR when a query throws', async () => {
    vi.spyOn(prisma.crmCampaign, 'findMany').mockRejectedValue(
      new Error('boom'),
    )

    expectErr(
      await CrmReportLookupRepository.names('w', { campaignIds: ['c'] }),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmReportLookupRepository.filterOptions('w'),
      'DATABASE_ERROR',
    )
  })
})
