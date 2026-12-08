import { beforeEach, describe, expect, it, vi } from 'vitest'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/repositories/crm-lead-funnel.repository')
vi.mock('@/src/services/crm-lead-automation.service', () => ({
  CrmLeadAutomationService: { trigger: vi.fn() },
}))

import { databaseError } from '@/src/errors'
import { CrmLeadFunnelRepository } from '@/src/repositories/crm-lead-funnel.repository'
import { CrmLeadAutomationService } from '@/src/services/crm-lead-automation.service'
import { CrmLeadFunnelTrigger } from '@/src/services/crm-lead-funnel-trigger'

describe('CrmLeadFunnelTrigger.fire', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(CrmLeadAutomationService.trigger).mockResolvedValue(
      ok({ applied: true }),
    )
  })

  it('resolves the lead and triggers the event with source and refId', async () => {
    vi.mocked(CrmLeadFunnelRepository.findLeadId).mockResolvedValue(
      ok('lead-1'),
    )

    await CrmLeadFunnelTrigger.fire(
      { workspaceId: 'ws-1', opportunityId: 'opp-1' },
      'SALE_CONFIRMED',
      'opportunity_stage',
      'opp-1',
    )

    expect(CrmLeadAutomationService.trigger).toHaveBeenCalledWith({
      workspaceId: 'ws-1',
      leadId: 'lead-1',
      event: 'SALE_CONFIRMED',
      source: 'opportunity_stage',
      refId: 'opp-1',
      opportunityId: 'opp-1',
    })
  })

  it('carries the loss reason of a SALE_LOST to the automation', async () => {
    vi.mocked(CrmLeadFunnelRepository.findLeadId).mockResolvedValue(
      ok('lead-1'),
    )

    await CrmLeadFunnelTrigger.fire(
      { workspaceId: 'ws-1', leadId: 'lead-1' },
      'SALE_LOST',
      'proposal_status',
      'doc-1',
      { lossReason: 'NO_INTEREST', lossDetail: 'Sem verba agora' },
    )

    expect(CrmLeadAutomationService.trigger).toHaveBeenCalledWith({
      workspaceId: 'ws-1',
      leadId: 'lead-1',
      event: 'SALE_LOST',
      source: 'proposal_status',
      refId: 'doc-1',
      lossReason: 'NO_INTEREST',
      lossDetail: 'Sem verba agora',
    })
  })

  it('does nothing when no lead is found', async () => {
    vi.mocked(CrmLeadFunnelRepository.findLeadId).mockResolvedValue(ok(null))

    await CrmLeadFunnelTrigger.fire({ workspaceId: 'ws-1' }, 'DEMO_DONE', 'x')

    expect(CrmLeadAutomationService.trigger).not.toHaveBeenCalled()
  })

  it('does nothing when the lookup fails', async () => {
    vi.mocked(CrmLeadFunnelRepository.findLeadId).mockResolvedValue(
      err(databaseError('boom')),
    )

    await CrmLeadFunnelTrigger.fire({ workspaceId: 'ws-1' }, 'DEMO_DONE', 'x')

    expect(CrmLeadAutomationService.trigger).not.toHaveBeenCalled()
  })

  it('swallows an automation failure', async () => {
    vi.mocked(CrmLeadFunnelRepository.findLeadId).mockResolvedValue(
      ok('lead-1'),
    )
    vi.mocked(CrmLeadAutomationService.trigger).mockResolvedValue(
      err(databaseError('boom')),
    )

    await expect(
      CrmLeadFunnelTrigger.fire({ workspaceId: 'ws-1' }, 'SALE_LOST', 'x'),
    ).resolves.toBeUndefined()
  })

  it('swallows a thrown error', async () => {
    vi.mocked(CrmLeadFunnelRepository.findLeadId).mockRejectedValue(
      new Error('crash'),
    )

    await expect(
      CrmLeadFunnelTrigger.fire({ workspaceId: 'ws-1' }, 'SALE_LOST', 'x'),
    ).resolves.toBeUndefined()
  })
})
