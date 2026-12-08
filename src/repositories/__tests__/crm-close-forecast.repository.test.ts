import { afterEach, describe, expect, it, vi } from 'vitest'
import { seedCrmOpportunity } from '@/src/__tests__/factories/crm-opportunity.factory'
import {
  seedCrmPipeline,
  seedCrmPipelineStage,
} from '@/src/__tests__/factories/crm-pipeline.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmCloseForecastRepository } from '../crm-close-forecast.repository'

afterEach(() => {
  vi.restoreAllMocks()
})

async function seedDeal(
  workspaceId: string,
  userId: string,
  stageOverrides?: Parameters<typeof seedCrmPipelineStage>[1],
  dealOverrides?: Parameters<typeof seedCrmOpportunity>[4],
) {
  const pipeline = await seedCrmPipeline(workspaceId, userId)
  const stage = await seedCrmPipelineStage(pipeline.id, {
    name: 'Qualified',
    probability: 40,
    ...stageOverrides,
  })
  return seedCrmOpportunity(
    workspaceId,
    userId,
    pipeline.id,
    stage.id,
    dealOverrides,
  )
}

describe('CrmCloseForecastRepository', () => {
  it('should return null policy before settings exist and save it with upsert', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])

    expect(
      expectOk(await CrmCloseForecastRepository.findPolicy(workspace.id)),
    ).toBeNull()

    const created = expectOk(
      await CrmCloseForecastRepository.upsertPolicy(workspace.id, {
        closeDateWarningEnabled: false,
        updatedById: user.id,
      }),
    )
    expect(created.closeDateWarningEnabled).toBe(false)

    const updated = expectOk(
      await CrmCloseForecastRepository.upsertPolicy(workspace.id, {
        closeDateLateStageProbability: 80,
        updatedById: user.id,
      }),
    )
    expect(updated.closeDateLateStageProbability).toBe(80)
    expect(
      expectOk(await CrmCloseForecastRepository.findPolicy(workspace.id)),
    ).toEqual(updated)
  })

  it('should list open deals without close date using the stage probability fallback', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const noProb = await seedDeal(workspace.id, user.id)
    const withProb = await seedDeal(workspace.id, user.id)
    await prisma.crmOpportunity.update({
      where: { id: withProb.id },
      data: { probability: 90, amount: 1500 },
    })
    await seedDeal(workspace.id, user.id, undefined, {
      deletedAt: new Date(),
    })
    const dated = await seedDeal(workspace.id, user.id)
    await prisma.crmOpportunity.update({
      where: { id: dated.id },
      data: { closeDate: new Date() },
    })
    await seedDeal(workspace.id, user.id, { category: 'WON' })

    const rows = expectOk(
      await CrmCloseForecastRepository.listOpenWithoutCloseDate(workspace.id),
    )
    const byId = new Map(rows.map((row) => [row.id, row]))

    expect(rows).toHaveLength(2)
    expect(byId.get(noProb.id)?.probability).toBe(40)
    expect(byId.get(noProb.id)?.amount).toBeNull()
    expect(byId.get(withProb.id)?.probability).toBe(90)
    expect(byId.get(withProb.id)?.amount).toBe(1500)
    expect(byId.get(withProb.id)?.stageName).toBe('Qualified')
  })

  it('should find an opportunity with numeric amount or null, and not found otherwise', async () => {
    const [workspace, other, user] = await Promise.all([
      seedWorkspace(),
      seedWorkspace(),
      seedUser(),
    ])
    const noAmount = await seedDeal(workspace.id, user.id)
    const withAmount = await seedDeal(workspace.id, user.id)
    await prisma.crmOpportunity.update({
      where: { id: withAmount.id },
      data: { amount: 250.5 },
    })

    expect(
      expectOk(
        await CrmCloseForecastRepository.findOpportunity(
          noAmount.id,
          workspace.id,
        ),
      ).amount,
    ).toBeNull()
    expect(
      expectOk(
        await CrmCloseForecastRepository.findOpportunity(
          withAmount.id,
          workspace.id,
        ),
      ).amount,
    ).toBe(250.5)
    expectErr(
      await CrmCloseForecastRepository.findOpportunity(noAmount.id, other.id),
      'RESOURCE_NOT_FOUND',
    )
  })

  it('should return DATABASE_ERROR when a query throws', async () => {
    const boom = new Error('boom')
    vi.spyOn(prisma.crmSettings, 'findUnique').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmSettings, 'upsert').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmOpportunity, 'findMany').mockRejectedValueOnce(boom)
    vi.spyOn(prisma.crmOpportunity, 'findFirst').mockRejectedValueOnce(boom)

    expectErr(
      await CrmCloseForecastRepository.findPolicy('w'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmCloseForecastRepository.upsertPolicy('w', { updatedById: 'u' }),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmCloseForecastRepository.listOpenWithoutCloseDate('w'),
      'DATABASE_ERROR',
    )
    expectErr(
      await CrmCloseForecastRepository.findOpportunity('o', 'w'),
      'DATABASE_ERROR',
    )
  })
})
