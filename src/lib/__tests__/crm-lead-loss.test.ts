import { describe, expect, it } from 'vitest'
import {
  CRM_LEAD_LOSS_CLEARED,
  crmLeadLossColumns,
  crmLeadLossLabel,
} from '@/src/lib/crm-lead-loss'
import { CRM_OPPORTUNITY_LOSS_REASONS } from '@/src/lib/crm-opportunity-loss-reason'

describe('crmLeadLossColumns()', () => {
  it.each(CRM_OPPORTUNITY_LOSS_REASONS)(
    'writes %s and its pt-BR label into the legacy text',
    (lossReason) => {
      const columns = crmLeadLossColumns({ lossReason })
      expect(columns.lossReason).toBe(lossReason)
      expect(columns.lostReason).toEqual(expect.any(String))
      expect(columns.lostReason).not.toBe(lossReason)
    },
  )

  it('trims the detail and turns a blank one into null', () => {
    expect(
      crmLeadLossColumns({ lossReason: 'PRICE', lossDetail: '  caro  ' })
        .lossDetail,
    ).toBe('caro')
    expect(
      crmLeadLossColumns({ lossReason: 'PRICE', lossDetail: '   ' })
        .lossDetail,
    ).toBeNull()
  })

  it('keeps the resume date only for a postponed project', () => {
    const lossResumeAt = new Date('2027-03-01T00:00:00Z')
    expect(
      crmLeadLossColumns({ lossReason: 'PROJECT_POSTPONED', lossResumeAt })
        .lossResumeAt,
    ).toEqual(lossResumeAt)
    expect(
      crmLeadLossColumns({ lossReason: 'NO_BUDGET', lossResumeAt })
        .lossResumeAt,
    ).toBeNull()
  })

  it('clears the legacy note and retry date', () => {
    expect(crmLeadLossColumns({ lossReason: 'PRICE' })).toMatchObject({
      lostNote: null,
      retryAt: null,
    })
  })
})

describe('CRM_LEAD_LOSS_CLEARED', () => {
  it('nulls every loss column', () => {
    expect(Object.values(CRM_LEAD_LOSS_CLEARED).every((v) => v === null)).toBe(
      true,
    )
    expect(Object.keys(CRM_LEAD_LOSS_CLEARED)).toEqual(
      expect.arrayContaining(['lossReason', 'lossDetail', 'lossResumeAt']),
    )
  })
})

describe('crmLeadLossLabel()', () => {
  it('prefers the structured reason', () => {
    expect(
      crmLeadLossLabel({ lossReason: 'PRICE', lostReason: 'texto' }),
    ).toBe('Preço')
  })

  it('falls back to the legacy text of an older lead', () => {
    expect(
      crmLeadLossLabel({ lossReason: null, lostReason: 'Sem resposta' }),
    ).toBe('Sem resposta')
    expect(crmLeadLossLabel({ lossReason: null, lostReason: null })).toBeNull()
  })
})
