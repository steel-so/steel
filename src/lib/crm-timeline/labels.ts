import type { TimelineCategory, TimelineOrigin } from './types'

export const CATEGORY_LABELS: Record<TimelineCategory, string> = {
  CAPTURE: 'Captação e origem',
  PROFILE_CHANGE: 'Alteração cadastral',
  LIST_MEMBERSHIP: 'Listas e segmentos',
  CAMPAIGN_RECEIVED: 'Campanhas recebidas',
  CONTENT_ACCESSED: 'Conteúdo acessado',
  CLICK_REPLY: 'Cliques e respostas',
  CONVERSATION: 'Conversas',
  SCORE_CHANGE: 'Score',
  COMMERCIAL_MOVE: 'Movimentação comercial',
  PROPOSAL_NEGOTIATION: 'Proposta e negociação',
  SALE_WON_LOST: 'Venda realizada ou perdida',
  CANCELLATION: 'Cancelamentos',
  AUTOMATION_REVERTED: 'Automação revertida',
  COMMS_BLOCK_OPTOUT: 'Bloqueio e descadastro',
}

export const ORIGIN_LABELS: Record<TimelineOrigin, string> = {
  USER: 'Usuário',
  AUTOMATION: 'Automação',
  SYSTEM: 'Sistema',
  WEBHOOK: 'Externo',
  API: 'API',
  IMPORT: 'Importação',
  AI: 'IA',
}

/** Display name of whoever did it when no user name is known. */
export function fallbackActorLabel(origin: TimelineOrigin): string {
  return ORIGIN_LABELS[origin]
}

const SOURCE_PREFIXES: [string, string][] = [
  ['ui', 'Manual (interface)'],
  ['api', 'API'],
  ['public-api', 'API pública'],
  ['form', 'Formulário'],
  ['whatsapp', 'WhatsApp'],
  ['broadcast', 'Transmissão WhatsApp'],
  ['campaign', 'Campanha'],
  ['email-campaign', 'Campanha de e-mail'],
  ['newsletter', 'Newsletter'],
  ['workflow', 'Workflow'],
  ['cadence', 'Cadência'],
  ['worker', 'Processamento em segundo plano'],
  ['webhook', 'Webhook'],
  ['import', 'Importação'],
  ['site', 'Site'],
  ['email', 'E-mail'],
  ['proposal', 'Proposta'],
  ['document', 'Documento'],
  ['list', 'Lista'],
  ['duplicates', 'Duplicados'],
  ['scoring-rule', 'Regra de score'],
  ['lead', 'Lead'],
  ['opportunity', 'Oportunidade'],
  ['meeting', 'Reunião'],
  ['contract', 'Contrato'],
]

/** Channel label of a `source` reference (`form:abc` -> `Formulário`). */
export function describeSource(
  source: string | null | undefined,
  origin: TimelineOrigin,
): string {
  if (source) {
    const head = source.split(':')[0].toLowerCase()
    const found = SOURCE_PREFIXES.find(([prefix]) => prefix === head)
    if (found) return found[1]
  }
  if (origin === 'AI') return 'IA'
  if (origin === 'AUTOMATION') return 'Automação'
  if (origin === 'API') return 'API'
  if (origin === 'IMPORT') return 'Importação'
  if (origin === 'WEBHOOK') return 'Externo'
  return source ?? ORIGIN_LABELS[origin]
}
