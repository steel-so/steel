import { describe, expect, it } from 'vitest'
import type { CrmLeadStageEventDTO } from '@/types/crm-lead'
import { resolveRevertTarget } from '../crm-lead-revert'

function stageEvent(
  overrides: Partial<CrmLeadStageEventDTO> = {},
): CrmLeadStageEventDTO {
  return {
    id: 'ev1',
    leadId: 'l1',
    fromStage: 'RECEIVED',
    toStage: 'QUALIFIED',
    mode: 'AUTOMATIC',
    event: 'COMMERCIAL_INTEREST',
    source: 'whatsapp',
    refId: null,
    actorId: null,
    previousSnapshot: null,
    createdAt: '2026-12-08T12:00:00.000Z',
    revertedAt: null,
    revertedById: null,
    ...overrides,
  }
}

describe('resolveRevertTarget', () => {
  it('should be ready for an automatic move that is still in force', () => {
    const event = stageEvent()
    expect(resolveRevertTarget([event], 'ev1')).toEqual({
      status: 'ready',
      event,
    })
  })

  it('should report an id that is not in the history', () => {
    expect(resolveRevertTarget([stageEvent()], 'nope')).toEqual({
      status: 'missing',
    })
    expect(resolveRevertTarget([], 'ev1')).toEqual({ status: 'missing' })
  })

  it('should report a move that was already reverted', () => {
    const event = stageEvent({ revertedAt: '2026-12-08T13:00:00.000Z' })
    expect(resolveRevertTarget([event], 'ev1').status).toBe('already-reverted')
  })

  it('should refuse the entry a revert itself wrote', () => {
    const event = stageEvent({ source: 'revert' })
    expect(resolveRevertTarget([event], 'ev1').status).toBe('not-revertible')
  })
})
