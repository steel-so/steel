import { beforeEach, describe, expect, it, vi } from 'vitest'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-lead.repository')
vi.mock('@/src/services/crm-lead-automation.service')
vi.mock('@/lib/axiom/logger')

import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadAutomationService } from '@/src/services/crm-lead-automation.service'
import {
  resolveLeadIdForClick,
  triggerLearnMoreClick,
} from '../crm-lead-automation-link'

const leads = vi.mocked(CrmLeadRepository)
const automation = vi.mocked(CrmLeadAutomationService)

const base = {
  workspaceId: 'ws1',
  source: 'campaign_click' as const,
  refId: 'rec1',
}

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

beforeEach(() => {
  vi.resetAllMocks()
  automation.trigger.mockResolvedValue(ok({ applied: true }))
})

describe('resolveLeadIdForClick()', () => {
  it('should return the given lead id without any lookup', async () => {
    expect(
      await resolveLeadIdForClick({ workspaceId: 'ws1', leadId: 'l1' }),
    ).toBe('l1')
    expect(leads.findOpenByContacts).not.toHaveBeenCalled()
  })

  it('should look the lead up by normalized e-mail and phone', async () => {
    leads.findOpenByContacts.mockResolvedValue(ok({ id: 'l2' } as never))
    const id = await resolveLeadIdForClick({
      workspaceId: 'ws1',
      emails: [' Ana@Exemplo.com ', null, 'ana@exemplo.com'],
      phones: ['+55 (11) 99999-0000', undefined],
    })
    expect(id).toBe('l2')
    expect(leads.findOpenByContacts).toHaveBeenCalledWith('ws1', {
      emails: ['ana@exemplo.com'],
      phones: ['5511999990000'],
    })
  })

  it('should return null with no contact, no match or a failed lookup', async () => {
    expect(await resolveLeadIdForClick({ workspaceId: 'ws1' })).toBeNull()
    leads.findOpenByContacts.mockResolvedValueOnce(ok(null))
    expect(
      await resolveLeadIdForClick({ workspaceId: 'ws1', emails: ['a@b.co'] }),
    ).toBeNull()
    leads.findOpenByContacts.mockResolvedValueOnce(err(databaseError('x')))
    expect(
      await resolveLeadIdForClick({ workspaceId: 'ws1', emails: ['a@b.co'] }),
    ).toBeNull()
  })
})

describe('triggerLearnMoreClick()', () => {
  it('should fire LEARN_MORE_CLICK for the resolved lead with the ref id', async () => {
    triggerLearnMoreClick({ ...base, leadId: 'l1' })
    await settle()
    expect(automation.trigger).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      leadId: 'l1',
      event: 'LEARN_MORE_CLICK',
      source: 'campaign_click',
      refId: 'rec1',
    })
  })

  it('should do nothing when the lead cannot be resolved', async () => {
    leads.findOpenByContacts.mockResolvedValue(ok(null))
    triggerLearnMoreClick({ ...base, emails: ['ninguem@exemplo.com'] })
    await settle()
    expect(automation.trigger).not.toHaveBeenCalled()
  })

  it('should swallow a failed or throwing trigger', async () => {
    automation.trigger.mockResolvedValueOnce(err(databaseError('x')))
    triggerLearnMoreClick({ ...base, leadId: 'l1' })
    automation.trigger.mockRejectedValueOnce(new Error('boom'))
    triggerLearnMoreClick({ ...base, leadId: 'l1' })
    await settle()
    expect(automation.trigger).toHaveBeenCalledTimes(2)
  })
})
