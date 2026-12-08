/**
 * Etapas do funil de vendas, na ordem do funil. É a fonte única da lista, dos
 * rótulos e da noção de "avançar": nenhuma tela ou serviço repete a ordem.
 */
export const CRM_LEAD_STAGES = [
  'RECEIVED',
  'QUALIFIED',
  'IN_SERVICE',
  'DEMO_SCHEDULED',
  'DEMO_DONE',
  'PROPOSAL_SENT',
  'NEGOTIATION',
  'AWAITING_APPROVAL',
  'WON',
  'LOST',
] as const

export type CrmLeadStageValue = (typeof CRM_LEAD_STAGES)[number]

/** Eventos que a automação do funil entende (`LeadAutomationEvent`). */
export const CRM_LEAD_AUTOMATION_EVENTS = [
  'LEARN_MORE_CLICK',
  'COMMERCIAL_INTEREST',
  'SERVICE_STARTED',
  'DEMO_SCHEDULED',
  'DEMO_DONE',
  'PROPOSAL_SENT',
  'PROPOSAL_AWAITING_APPROVAL',
  'SALE_CONFIRMED',
  'SALE_LOST',
] as const

const PROPOSAL_STAGE_INDEX = CRM_LEAD_STAGES.indexOf('PROPOSAL_SENT')

/** Etapas em que o lead ainda está em jogo (tudo menos WON e LOST). */
export const CRM_LEAD_OPEN_STAGE_VALUES = [
  'RECEIVED',
  'QUALIFIED',
  'IN_SERVICE',
  'DEMO_SCHEDULED',
  'DEMO_DONE',
  'PROPOSAL_SENT',
  'NEGOTIATION',
  'AWAITING_APPROVAL',
] as const

export const CRM_LEAD_STAGE_LABELS: Record<CrmLeadStageValue, string> = {
  RECEIVED: 'Lead recebido',
  QUALIFIED: 'Lead qualificado',
  IN_SERVICE: 'Em atendimento',
  DEMO_SCHEDULED: 'Demonstração agendada',
  DEMO_DONE: 'Demonstração realizada',
  PROPOSAL_SENT: 'Proposta enviada',
  NEGOTIATION: 'Em negociação',
  AWAITING_APPROVAL: 'Aguardando aprovação',
  WON: 'Venda realizada',
  LOST: 'Venda perdida',
}

/** A sale can be closed as won from the first proposal stage until approval. */
export function canCloseLeadWonFrom(stage: CrmLeadStageValue): boolean {
  return (
    !isClosedLeadStage(stage) && leadStageIndex(stage) >= PROPOSAL_STAGE_INDEX
  )
}

export function leadStageIndex(stage: CrmLeadStageValue): number {
  return CRM_LEAD_STAGES.indexOf(stage)
}

export function isClosedLeadStage(stage: CrmLeadStageValue): boolean {
  return stage === 'WON' || stage === 'LOST'
}

/** `true` when `to` sits strictly further down the funnel than `from`. */
export function isStageAfter(
  to: CrmLeadStageValue,
  from: CrmLeadStageValue,
): boolean {
  return leadStageIndex(to) > leadStageIndex(from)
}

/** `true` when `stage` is `floor` or any later stage. */
export function isStageAtLeast(
  stage: CrmLeadStageValue,
  floor: CrmLeadStageValue,
): boolean {
  return leadStageIndex(stage) >= leadStageIndex(floor)
}
