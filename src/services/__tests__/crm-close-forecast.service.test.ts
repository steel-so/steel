import { Prisma } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { notFound } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/audit')
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-close-forecast.repository')
vi.mock('@/src/repositories/crm-activity.repository')

import { CrmActivityRepository } from '@/src/repositories/crm-activity.repository'
import { CrmCloseForecastRepository } from '@/src/repositories/crm-close-forecast.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { CrmCloseForecastService } from '../crm-close-forecast.service'

const repo = vi.mocked(CrmCloseForecastRepository)

function asRole(role: 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER') {
  vi.mocked(MembershipRepository).findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role })),
  )
}

function deal(overrides: Record<string, unknown> = {}) {
  return {
    id: 'o1',
    closeDate: null as Date | null,
    amount: 1000,
    probability: null as number | null,
    stage: { name: 'Proposta', probability: 60, category: 'OPEN' },
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  asRole('MEMBER')
  vi.spyOn(WorkspaceModuleAccessRepository, 'isEnabled').mockResolvedValue(
    ok(true),
  )
  repo.findPolicy.mockResolvedValue(ok(null))
})

describe('CrmCloseForecastService.getOpportunityForecast', () => {
  it('warns on a late-stage deal without a close date and weights by the stage', async () => {
    repo.findOpportunity.mockResolvedValue(ok(deal()))

    const forecast = expectOk(
      await CrmCloseForecastService.getOpportunityForecast('u1', 'ws1', 'o1'),
    )

    expect(forecast.missingCloseDateWarning).toBe(true)
    expect(forecast.probability).toBe(60)
    expect(forecast.weightedAmount).toBe(600)
    expect(forecast.closeDate).toBeNull()
  })

  it('uses the deal probability override and drops the warning once dated', async () => {
    repo.findOpportunity.mockResolvedValue(
      ok(
        deal({
          probability: 90,
          closeDate: new Date('2026-12-31T12:00:00.000Z'),
        }),
      ),
    )

    const forecast = expectOk(
      await CrmCloseForecastService.getOpportunityForecast('u1', 'ws1', 'o1'),
    )

    expect(forecast.missingCloseDateWarning).toBe(false)
    expect(forecast.weightedAmount).toBe(900)
    expect(forecast.closeDate).toBe('2026-12-31T12:00:00.000Z')
  })

  it('does not warn when the workspace turned the warning off', async () => {
    repo.findPolicy.mockResolvedValue(
      ok({
        closeDateWarningEnabled: false,
        closeDateLateStageProbability: 50,
      }),
    )
    repo.findOpportunity.mockResolvedValue(ok(deal()))

    const forecast = expectOk(
      await CrmCloseForecastService.getOpportunityForecast('u1', 'ws1', 'o1'),
    )
    expect(forecast.missingCloseDateWarning).toBe(false)
    expect(forecast.policy.warningEnabled).toBe(false)
  })

  it('never blocks: a missing date is only a flag on the result', async () => {
    repo.findOpportunity.mockResolvedValue(
      ok(deal({ amount: new Prisma.Decimal(10).toNumber() })),
    )
    const result = await CrmCloseForecastService.getOpportunityForecast(
      'u1',
      'ws1',
      'o1',
    )
    expect(result.ok).toBe(true)
  })
})

describe('CrmCloseForecastService.updatePolicy', () => {
  it('lets an owner save the policy', async () => {
    asRole('OWNER')
    repo.upsertPolicy.mockResolvedValue(
      ok({
        closeDateWarningEnabled: true,
        closeDateLateStageProbability: 70,
      }),
    )

    const policy = expectOk(
      await CrmCloseForecastService.updatePolicy('u1', 'ws1', {
        lateStageProbability: 70,
      }),
    )

    expect(policy).toEqual({ warningEnabled: true, lateStageProbability: 70 })
    expect(repo.upsertPolicy).toHaveBeenCalledWith(
      'ws1',
      expect.objectContaining({
        closeDateLateStageProbability: 70,
        updatedById: 'u1',
      }),
    )
    expect(vi.mocked(CrmActivityRepository).record).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws1',
        actorUserId: 'u1',
        action: 'UPDATED',
        entity: 'settings',
        summary: 'atualizou Configuração (lateStageProbability)',
      }),
    )
  })

  it('forbids a regular member', async () => {
    asRole('MEMBER')
    expectErr(
      await CrmCloseForecastService.updatePolicy('u1', 'ws1', {
        warningEnabled: false,
      }),
      'FORBIDDEN',
    )
    expect(repo.upsertPolicy).not.toHaveBeenCalled()
  })
})

describe('CrmCloseForecastService remaining branches', () => {
  const boom = err(notFound('CrmOpportunity'))

  it('getPolicy returns the defaults without a row and the stored policy otherwise', async () => {
    const defaults = expectOk(
      await CrmCloseForecastService.getPolicy('u1', 'ws1'),
    )
    expect(defaults).toHaveProperty('warningEnabled')

    repo.findPolicy.mockResolvedValue(
      ok({ closeDateWarningEnabled: false, closeDateLateStageProbability: 33 }),
    )
    expect(
      expectOk(await CrmCloseForecastService.getPolicy('u1', 'ws1')),
    ).toEqual({ warningEnabled: false, lateStageProbability: 33 })
  })

  it('getPolicy propagates a read failure and a denied membership', async () => {
    repo.findPolicy.mockResolvedValue(boom as never)
    expectErr(await CrmCloseForecastService.getPolicy('u1', 'ws1'))

    vi.mocked(MembershipRepository).findByUserAndWorkspace.mockResolvedValue(
      ok(null as never),
    )
    expectErr(await CrmCloseForecastService.getPolicy('u1', 'ws1'), 'FORBIDDEN')
  })

  it('updatePolicy propagates a save failure', async () => {
    asRole('ADMIN')
    repo.upsertPolicy.mockResolvedValue(boom as never)
    expectErr(
      await CrmCloseForecastService.updatePolicy('u1', 'ws1', {
        warningEnabled: true,
      }),
    )
  })

  it('getOpportunityForecast propagates opportunity, policy and access failures', async () => {
    repo.findOpportunity.mockResolvedValue(boom as never)
    expectErr(
      await CrmCloseForecastService.getOpportunityForecast('u1', 'ws1', 'o1'),
    )

    repo.findOpportunity.mockResolvedValue(ok(deal()))
    repo.findPolicy.mockResolvedValue(boom as never)
    expectErr(
      await CrmCloseForecastService.getOpportunityForecast('u1', 'ws1', 'o1'),
    )

    vi.mocked(MembershipRepository).findByUserAndWorkspace.mockResolvedValue(
      ok(null as never),
    )
    expectErr(
      await CrmCloseForecastService.getOpportunityForecast('u1', 'ws1', 'o1'),
      'FORBIDDEN',
    )
  })
})
