import { Prisma } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/audit')
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-close-forecast.repository')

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
