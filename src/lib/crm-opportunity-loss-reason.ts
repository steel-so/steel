/**
 * Fixed list of opportunity loss reasons. Client-safe (no Prisma import) so
 * the schema, the service, the UI and the funnel agent share one source of
 * truth for values and pt-BR labels.
 */
export const CRM_OPPORTUNITY_LOSS_REASONS = [
  'PRICE',
  'COMPETITOR_HIRED',
  'NO_BUDGET',
  'NO_INTEREST',
  'NO_RESPONSE',
  'PRODUCT_MISMATCH',
  'PROJECT_CANCELED',
  'PROJECT_POSTPONED',
] as const

export type CrmOpportunityLossReasonValue =
  (typeof CRM_OPPORTUNITY_LOSS_REASONS)[number]

export const CRM_OPPORTUNITY_LOSS_REASON_LABELS: Record<
  CrmOpportunityLossReasonValue,
  string
> = {
  PRICE: 'Preço',
  COMPETITOR_HIRED: 'Contratação de concorrente',
  NO_BUDGET: 'Falta de orçamento',
  NO_INTEREST: 'Falta de interesse',
  NO_RESPONSE: 'Ausência de retorno',
  PRODUCT_MISMATCH: 'Produto incompatível com a necessidade',
  PROJECT_CANCELED: 'Projeto cancelado',
  PROJECT_POSTPONED: 'Projeto adiado',
}

/** Only this reason accepts a resume date. */
export const CRM_LOSS_REASON_WITH_RESUME_DATE: CrmOpportunityLossReasonValue =
  'PROJECT_POSTPONED'

export function crmOpportunityLossReasonLabel(
  reason: string | null | undefined,
): string {
  if (!reason) return 'Sem motivo informado'
  return (
    CRM_OPPORTUNITY_LOSS_REASON_LABELS[
      reason as CrmOpportunityLossReasonValue
    ] ?? reason
  )
}

export const CRM_OPPORTUNITY_LOSS_REASON_OPTIONS =
  CRM_OPPORTUNITY_LOSS_REASONS.map((value) => ({
    value,
    label: CRM_OPPORTUNITY_LOSS_REASON_LABELS[value],
  }))
