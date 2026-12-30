import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmOpportunity } from '@/src/__tests__/factories/crm-opportunity.factory'
import {
  createFakeCrmPipeline,
  createFakeCrmPipelineStage,
} from '@/src/__tests__/factories/crm-pipeline.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'

vi.mock('@/src/services/crm-linked-records', () => ({
  assertLinkedRecords: vi.fn(async () => ({ ok: true, value: true })),
}))
vi.mock('@/src/services/crm-notifications')
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-opportunity.repository')
vi.mock('@/src/repositories/crm-pipeline.repository')
vi.mock('@/src/repositories/crm-activity.repository')
vi.mock('@/src/repositories/crm-custom-field.repository')
vi.mock('@/src/services/crm-workflow-dispatcher', () => ({
  dispatchCrmWorkflowRecordEvent: vi.fn(async () => undefined),
}))
vi.mock('@/src/services/crm-lead-funnel-trigger', () => ({
  CrmLeadFunnelTrigger: { fire: vi.fn().mockResolvedValue(undefined) },
}))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))

import { CrmCustomFieldValueRepository } from '@/src/repositories/crm-custom-field.repository'
import { CrmOpportunityRepository } from '@/src/repositories/crm-opportunity.repository'
import {
  CrmPipelineRepository,
  CrmPipelineStageRepository,
} from '@/src/repositories/crm-pipeline.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { CrmLeadFunnelTrigger } from '../crm-lead-funnel-trigger'
import { CrmOpportunityService } from '../crm-opportunity.service'

const opportunities = vi.mocked(CrmOpportunityRepository)
const stages = vi.mocked(CrmPipelineStageRepository)
const fire = vi.mocked(CrmLeadFunnelTrigger.fire)

const stage = (id: string, category: 'OPEN' | 'WON' | 'LOST') =>
  createFakeCrmPipelineStage({ id, pipelineId: 'pl1', category })

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(MembershipRepository.findByUserAndWorkspace).mockResolvedValue(
    ok(createFakeMembership({ role: 'MEMBER' })),
  )
  vi.mocked(CrmCustomFieldValueRepository.listByRecords).mockResolvedValue(
    ok([]),
  )
  vi.mocked(CrmPipelineRepository.findById).mockResolvedValue(
    ok(createFakeCrmPipeline({ id: 'pl1' })),
  )
  opportunities.findById.mockResolvedValue(
    ok(
      createFakeCrmOpportunity({
        id: 'op1',
        pipelineId: 'pl1',
        stageId: 's-open',
        wonAt: null,
      }),
    ),
  )
  opportunities.update.mockResolvedValue(
    ok(createFakeCrmOpportunity({ id: 'op1', leadId: 'lead1' })),
  )
})

describe('CrmOpportunityService.update() funnel events', () => {
  it('fires SALE_CONFIRMED when the deal moves to a WON stage', async () => {
    stages.findById.mockResolvedValue(ok(stage('s-won', 'WON')))
    expectOk(
      await CrmOpportunityService.update('u1', 'ws1', 'op1', {
        stageId: 's-won',
      }),
    )
    expect(fire).toHaveBeenCalledWith(
      { workspaceId: 'ws1', leadId: 'lead1', opportunityId: 'op1' },
      'SALE_CONFIRMED',
      'opportunity_stage',
      'op1',
    )
  })

  it('fires SALE_LOST with the loss reason when the deal moves to a LOST stage', async () => {
    stages.findById.mockResolvedValue(ok(stage('s-lost', 'LOST')))
    opportunities.update.mockResolvedValue(
      ok(
        createFakeCrmOpportunity({
          id: 'op1',
          leadId: 'lead1',
          lossReason: 'PROJECT_POSTPONED',
          lossDetail: 'Volta em março',
          lossResumeAt: new Date('2027-03-01T00:00:00Z'),
        }),
      ),
    )
    expectOk(
      await CrmOpportunityService.update('u1', 'ws1', 'op1', {
        stageId: 's-lost',
        lossReason: 'PROJECT_POSTPONED',
        lossDetail: 'Volta em março',
        lossResumeAt: new Date('2027-03-01T00:00:00Z'),
      }),
    )
    expect(fire).toHaveBeenCalledWith(
      { workspaceId: 'ws1', leadId: 'lead1', opportunityId: 'op1' },
      'SALE_LOST',
      'opportunity_stage',
      'op1',
      {
        lossReason: 'PROJECT_POSTPONED',
        lossDetail: 'Volta em março',
        lossResumeAt: new Date('2027-03-01T00:00:00Z'),
      },
    )
  })

  it('fires nothing between open stages or without a stage change', async () => {
    stages.findById.mockResolvedValue(ok(stage('s-open-2', 'OPEN')))
    expectOk(
      await CrmOpportunityService.update('u1', 'ws1', 'op1', {
        stageId: 's-open-2',
      }),
    )
    expectOk(
      await CrmOpportunityService.update('u1', 'ws1', 'op1', { name: 'X' }),
    )
    expect(fire).not.toHaveBeenCalled()
  })
})
