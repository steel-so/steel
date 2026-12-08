import { describe, expect, it } from 'vitest'
import {
  finalRunStatus,
  safeErrorMessage,
  stepStatusOf,
} from '@/src/lib/crm-workflow/run-status'
import {
  deriveRunSubject,
  timelineEntityOf,
} from '@/src/lib/crm-workflow/subject'

describe('finalRunStatus()', () => {
  it('fails when any step failed', () => {
    expect(
      finalRunStatus([{ nodeType: 'send-email', status: 'FAILED' }], false),
    ).toBe('FAILED')
    expect(finalRunStatus([], true)).toBe('FAILED')
  })

  it('completes when a step that does something completed', () => {
    expect(
      finalRunStatus(
        [
          { nodeType: 'filter', status: 'COMPLETED' },
          { nodeType: 'create-task', status: 'COMPLETED' },
        ],
        false,
      ),
    ).toBe('COMPLETED')
  })

  it('is skipped when nothing happened and something was held back', () => {
    expect(
      finalRunStatus(
        [
          { nodeType: 'filter', status: 'COMPLETED' },
          { nodeType: 'send-whatsapp-template', status: 'SKIPPED' },
        ],
        false,
      ),
    ).toBe('SKIPPED')
  })

  it('completes an empty flow', () => {
    expect(finalRunStatus([], false)).toBe('COMPLETED')
  })
})

describe('stepStatusOf()', () => {
  it('maps a skipped output to SKIPPED', () => {
    expect(stepStatusOf({ skipped: true, reason: 'blocked' })).toBe('SKIPPED')
    expect(stepStatusOf({ id: 'x' })).toBe('COMPLETED')
    expect(stepStatusOf(null)).toBe('COMPLETED')
  })
})

describe('safeErrorMessage()', () => {
  it('keeps one line and caps the size', () => {
    expect(safeErrorMessage(new Error('boom\n  at stack'))).toBe('boom')
    expect(safeErrorMessage('x'.repeat(900))).toHaveLength(500)
  })
})

describe('deriveRunSubject()', () => {
  it('reads the record, its type and a readable label', () => {
    expect(
      deriveRunSubject('RECORD_IS_UPDATED', {
        event: 'lead.stage_changed',
        entityType: 'lead',
        record: { id: 'lead-1', name: 'Ana', emails: ['ana@x.com'] },
      }),
    ).toEqual({
      triggerEvent: 'lead.stage_changed',
      entityType: 'lead',
      entityId: 'lead-1',
      entityLabel: 'Ana',
    })
  })

  it('names system launches and leaves the entity empty', () => {
    expect(deriveRunSubject('ON_A_SCHEDULE', { scheduledFor: 'x' })).toEqual({
      triggerEvent: 'scheduled',
      entityType: null,
      entityId: null,
      entityLabel: null,
    })
    expect(deriveRunSubject('WEBHOOK', null).triggerEvent).toBe('webhook')
  })

  it('falls back to the phone for the label', () => {
    expect(
      deriveRunSubject('LAUNCH_MANUALLY', {
        record: { id: 'p', phones: ['1199'] },
      }).entityLabel,
    ).toBe('1199')
  })
})

describe('timelineEntityOf()', () => {
  it('maps CRM entity types and rejects the rest', () => {
    expect(timelineEntityOf('lead')).toBe('LEAD')
    expect(timelineEntityOf('Opportunity')).toBe('OPPORTUNITY')
    expect(timelineEntityOf('task')).toBeNull()
    expect(timelineEntityOf(null)).toBeNull()
  })
})
