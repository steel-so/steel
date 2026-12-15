import type { CrmLeadRuleField, CrmLeadTemperature } from '@prisma/client'

/** Behavioural signals that classify and score a lead (no lead field). */
export const LEAD_SIGNAL_KINDS = [
  'newsletter_subscribed',
  'newsletter_opened',
  'newsletter_clicked',
  'lead_viewed',
  'lead_clicked',
  'lead_replied',
  'product_interest',
  'info_requested',
  'price_requested',
  'demo_requested',
  'proposal_requested',
  'no_interaction',
  'commercial_refusal',
] as const satisfies readonly CrmLeadRuleField[]

export type LeadSignalKind = (typeof LEAD_SIGNAL_KINDS)[number]

export function isLeadSignalKind(
  field: CrmLeadRuleField,
): field is LeadSignalKind {
  return (LEAD_SIGNAL_KINDS as readonly string[]).includes(field)
}

const LEVEL: Record<CrmLeadTemperature, number> = {
  COLD: 0,
  WARM: 1,
  HOT: 2,
  QUALIFIED: 3,
}
const BY_LEVEL: CrmLeadTemperature[] = ['COLD', 'WARM', 'HOT', 'QUALIFIED']

/**
 * Temperature a signal lifts the lead to: content interaction is WARM, interest
 * in the product HOT, a commercial request (info, price, demo, proposal)
 * QUALIFIED. Absence of interaction steps down one level and a refusal resets
 * to COLD, so they have no target level of their own.
 */
const SIGNAL_LEVEL: Partial<Record<LeadSignalKind, CrmLeadTemperature>> = {
  newsletter_subscribed: 'WARM',
  newsletter_opened: 'WARM',
  newsletter_clicked: 'WARM',
  lead_viewed: 'WARM',
  lead_clicked: 'WARM',
  lead_replied: 'WARM',
  product_interest: 'HOT',
  info_requested: 'QUALIFIED',
  price_requested: 'QUALIFIED',
  demo_requested: 'QUALIFIED',
  proposal_requested: 'QUALIFIED',
}

/** Points a signal awards when the workspace has no scoring rule for it. */
export const DEFAULT_SIGNAL_POINTS: Record<LeadSignalKind, number> = {
  newsletter_subscribed: 5,
  newsletter_opened: 2,
  newsletter_clicked: 5,
  lead_viewed: 2,
  lead_clicked: 5,
  lead_replied: 10,
  product_interest: 15,
  info_requested: 20,
  price_requested: 25,
  demo_requested: 30,
  proposal_requested: 35,
  no_interaction: -10,
  commercial_refusal: -30,
}

export const LEAD_SIGNAL_LABELS: Record<LeadSignalKind, string> = {
  newsletter_subscribed: 'Inscrição na newsletter',
  newsletter_opened: 'Abertura de e-mail',
  newsletter_clicked: 'Clique em e-mail',
  lead_viewed: 'Visualização de conteúdo',
  lead_clicked: 'Clique',
  lead_replied: 'Resposta',
  product_interest: 'Interesse no produto',
  info_requested: 'Solicitação de informações',
  price_requested: 'Solicitação de preço',
  demo_requested: 'Solicitação de demonstração',
  proposal_requested: 'Solicitação de proposta',
  no_interaction: 'Ausência de interação',
  commercial_refusal: 'Recusa comercial',
}

export const LEAD_TEMPERATURE_LABELS: Record<CrmLeadTemperature, string> = {
  COLD: 'Frio',
  WARM: 'Morno',
  HOT: 'Quente',
  QUALIFIED: 'Qualificado',
}

export function signalPoints(
  kind: LeadSignalKind,
  rules: { field: CrmLeadRuleField; points: number; active: boolean }[],
): number {
  const rule = rules.find((candidate) => candidate.field === kind)
  if (!rule) return DEFAULT_SIGNAL_POINTS[kind]
  return rule.active ? rule.points : 0
}

/** Folds the signals, oldest first, into the lead's temperature. */
export function temperatureFromSignals(
  signals: { kind: CrmLeadRuleField }[],
): CrmLeadTemperature {
  let level = 0
  for (const { kind } of signals) {
    if (kind === 'commercial_refusal') {
      level = 0
    } else if (kind === 'no_interaction') {
      level = Math.max(0, level - 1)
    } else {
      const target = SIGNAL_LEVEL[kind as LeadSignalKind]
      if (target) level = Math.max(level, LEVEL[target])
    }
  }
  return BY_LEVEL[level] ?? 'COLD'
}

const norm = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')

/** Words that turn a "no" into "not now". */
const DEFERRAL =
  /\b(agora|por enquanto|no momento|mais tarde|depois|ainda|talvez|outra hora|futuramente|hoje|proximo (mes|ano))\b/

/** Stop requests that stay a refusal even with a deferral word or an ask. */
const HARD_PHRASES = [
  '(pare|para|parem|parar|pode parar|podem parar) de (me )?(enviar|mandar|ligar|chamar)',
  'me deix(a|e|em) em paz',
  'chega de (mensagens?|ligacoes?|contatos?)',
  '(remov[ea]|tir[ae]|exclu[ia]|descadastr[ae])(-me)? (meu (numero|contato|cadastro)|da lista|ele da lista)',
  'me (tire|tira|remova|remove|exclua|exclui|descadastre|descadastra) (da|desta|dessa|do) (lista|base|grupo|cadastro)',
  'nao me (chame|procure|envie|mande|manda|ligue)',
  'ja (contratei|fechei) com outr',
]
/** A lone "pare" is a full message, never part of a longer sentence. */
const STOP_ALONE = '^\\s*(pare|parar|stop)\\W*$'
const HARD_REFUSAL = new RegExp(`\\b(${HARD_PHRASES.join('|')})|${STOP_ALONE}`)

/** The refusal phrases themselves; removed before looking for a commercial ask. */
const REFUSAL_PHRASES = new RegExp(
  `\\b(nao (tenho|temos) (mais )?interesse|sem interesse|nao me interessa|nao gostaria de receber|nao quero (mais )?receber|nao me incomod[ae]|nao quero|nao preciso|nao vou (querer|contratar)|${HARD_PHRASES.join('|')})|${STOP_ALONE}`,
  'g',
)

/** A positive commercial ask in the same message ("quero o plano", "quanto custa"). */
const COMMERCIAL_ASK =
  /\b(quero (?!cancelar|sair|parar)|gostaria|pode (me )?(mandar|enviar|ligar) (por|no)|me (envie|manda|mande)|proposta|orcamento|cotacao|demo|demonstracao|preco|precos|valor|valores|quanto (custa|fica|e|sai)|plano)/

const PATTERNS: [LeadSignalKind, RegExp][] = [
  ['commercial_refusal', REFUSAL_PHRASES],
  [
    'proposal_requested',
    /\b(proposta|orcamento|cotacao|me (envie|manda|mande) (os )?(valores|planos))\b/,
  ],
  [
    'demo_requested',
    /\b(demo|demonstracao|apresentacao|teste gratis|testar|agendar (uma )?(reuniao|call|conversa))\b/,
  ],
  [
    'price_requested',
    /\b(preco|precos|valor|valores|quanto (custa|fica|e|sai)|mensalidade|plano(s)? e valores|tabela de precos)\b/,
  ],
  [
    'info_requested',
    /\b(mais informacoes|informacoes|como funciona|quero saber|gostaria de saber|pode me explicar|me explica|detalhes|catalogo|brochura)\b/,
  ],
  [
    'product_interest',
    /\b(tenho interesse|me interessa|quero contratar|quero conhecer|gostei|interessad[oa]|quero assinar|quero comprar|fechar)\b/,
  ],
]

/** True when the text postpones ("não preciso agora") without a hard stop request. */
export function isPostponement(text: string): boolean {
  const body = norm(text)
  return DEFERRAL.test(body) && !HARD_REFUSAL.test(body)
}

/**
 * True when a "no" in the text is not a firm refusal: it is a postponement or
 * comes with a commercial ask ("não preciso de suporte, quero vendas").
 * Only an explicit stop request stays a refusal. Closing a lead depends on it.
 */
export function isSoftRefusal(text: string): boolean {
  const body = norm(text)
  if (HARD_REFUSAL.test(body)) return false
  if (DEFERRAL.test(body)) return true
  return COMMERCIAL_ASK.test(body.replace(REFUSAL_PHRASES, ' '))
}

/**
 * Keyword fallback that reads a customer message for commercial signals. It
 * runs when no AI is available; the AI classifier covers context and nuance.
 * A firm refusal wins over any other reading of the same message.
 */
export function detectCommercialSignals(text: string): LeadSignalKind[] {
  const body = norm(text)
  const found = PATTERNS.filter(([, pattern]) => {
    pattern.lastIndex = 0
    return pattern.test(body)
  }).map(([kind]) => kind)
  if (!found.includes('commercial_refusal')) return found
  // "Não tenho interesse" must not also read as interest.
  const rest = found.filter(
    (kind) => kind !== 'commercial_refusal' && kind !== 'product_interest',
  )
  if (isSoftRefusal(text)) return rest
  return ['commercial_refusal']
}

/** Signal names the AI may return; anything else is dropped. */
export const AI_COMMERCIAL_SIGNALS = [
  'product_interest',
  'info_requested',
  'price_requested',
  'demo_requested',
  'proposal_requested',
  'commercial_refusal',
] as const satisfies readonly LeadSignalKind[]

export function parseAiCommercialSignals(value: unknown): LeadSignalKind[] {
  if (!Array.isArray(value)) return []
  const valid = value.filter((item): item is LeadSignalKind =>
    (AI_COMMERCIAL_SIGNALS as readonly unknown[]).includes(item),
  )
  const unique = [...new Set(valid)]
  return unique.includes('commercial_refusal') ? ['commercial_refusal'] : unique
}
