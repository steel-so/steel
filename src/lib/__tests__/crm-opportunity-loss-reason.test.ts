import { describe, expect, it } from 'vitest'
import {
  CRM_OPPORTUNITY_LOSS_REASON_LABELS,
  CRM_OPPORTUNITY_LOSS_REASON_OPTIONS,
  CRM_OPPORTUNITY_LOSS_REASONS,
  crmOpportunityLossReasonLabel,
} from '../crm-opportunity-loss-reason'

describe('crm-opportunity-loss-reason', () => {
  it('lists the eight fixed reasons with a pt-BR label each', () => {
    expect(CRM_OPPORTUNITY_LOSS_REASONS).toHaveLength(8)
    expect(Object.keys(CRM_OPPORTUNITY_LOSS_REASON_LABELS).sort()).toEqual(
      [...CRM_OPPORTUNITY_LOSS_REASONS].sort(),
    )
    expect(CRM_OPPORTUNITY_LOSS_REASON_OPTIONS.map((o) => o.label)).toEqual([
      'Preço',
      'Contratação de concorrente',
      'Falta de orçamento',
      'Falta de interesse',
      'Ausência de retorno',
      'Produto incompatível com a necessidade',
      'Projeto cancelado',
      'Projeto adiado',
    ])
  })

  it('labels a stored value and falls back for missing or unknown ones', () => {
    expect(crmOpportunityLossReasonLabel('NO_BUDGET')).toBe(
      'Falta de orçamento',
    )
    expect(crmOpportunityLossReasonLabel(null)).toBe('Sem motivo informado')
    expect(crmOpportunityLossReasonLabel('LEGACY')).toBe('LEGACY')
  })
})
