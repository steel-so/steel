import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmLeadScoringRule } from '@/src/__tests__/factories/crm-lead.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/logger')
vi.mock('@/src/repositories/crm-lead-scoring-rule.repository')
vi.mock('@/src/repositories/crm-lead-signal.repository')

import { CrmLeadScoringRuleRepository } from '@/src/repositories/crm-lead-scoring-rule.repository'
import { CrmLeadSignalRepository } from '@/src/repositories/crm-lead-signal.repository'
import { CrmLeadSignalService as Service } from '../crm-lead-signal.service'

const rules = vi.mocked(CrmLeadScoringRuleRepository)
const signals = vi.mocked(CrmLeadSignalRepository)

const event = {
  workspaceId: 'ws1',
  contact: { phone: '5511999990000' },
  kind: 'price_requested' as const,
  eventKey: 'whatsapp:m1',
  source: 'whatsapp' as const,
}

beforeEach(() => {
  vi.clearAllMocks()
  rules.listByWorkspace.mockResolvedValue(ok([]))
  signals.findOpenLeadIds.mockResolvedValue(ok(['l1', 'l2']))
  signals.record.mockResolvedValue(
    ok({ recorded: true, temperature: 'QUALIFIED' }),
  )
})

describe('CrmLeadSignalService.record', () => {
  it('records the signal on every open lead with the default points', async () => {
    const result = expectOk(await Service.record(event))
    expect(result).toBe(2)
    expect(signals.record).toHaveBeenCalledWith(
      expect.objectContaining({
        leadId: 'l1',
        kind: 'price_requested',
        points: 25,
        ruleId: 'default:price_requested',
        interaction: true,
      }),
    )
  })

  it('takes the points of the workspace rule', async () => {
    rules.listByWorkspace.mockResolvedValue(
      ok([
        createFakeCrmLeadScoringRule({
          id: 'r9',
          workspaceId: 'ws1',
          field: 'price_requested',
          points: 40,
        }),
      ]),
    )
    await Service.record(event)
    expect(signals.record).toHaveBeenCalledWith(
      expect.objectContaining({ points: 40, ruleId: 'r9' }),
    )
  })

  it('books no points when the caller already awarded them', async () => {
    await Service.record({ ...event, awardPoints: false })
    expect(signals.record).toHaveBeenCalledWith(
      expect.objectContaining({ points: 0 }),
    )
  })

  it('counts only the leads the signal was new for', async () => {
    signals.record
      .mockResolvedValueOnce(ok({ recorded: false, temperature: null }))
      .mockResolvedValueOnce(ok({ recorded: true, temperature: 'WARM' }))
    expect(expectOk(await Service.record(event))).toBe(1)
  })

  it('does nothing when no open lead matches', async () => {
    signals.findOpenLeadIds.mockResolvedValue(ok([]))
    expect(expectOk(await Service.record(event))).toBe(0)
    expect(signals.record).not.toHaveBeenCalled()
  })
})

describe('CrmLeadSignalService.markIdleLeads', () => {
  it('marks idle leads without refreshing their interaction clock', async () => {
    signals.listIdleLeads.mockResolvedValue(
      ok([{ id: 'l1', workspaceId: 'ws1' }]),
    )
    const result = expectOk(
      await Service.markIdleLeads(new Date('2026-12-09T00:00:00Z'), 30, 100),
    )
    expect(result).toEqual({ candidates: 1, marked: 1 })
    expect(signals.record).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'no_interaction',
        points: -10,
        interaction: false,
        source: 'system',
      }),
    )
  })
})
