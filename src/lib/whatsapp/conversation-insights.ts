export const BUY_INTENTS = ['HIGH', 'MEDIUM', 'LOW', 'NONE'] as const
export type BuyIntent = (typeof BUY_INTENTS)[number]

export const BUY_INTENT_LABELS: Record<BuyIntent, string> = {
  HIGH: 'alta',
  MEDIUM: 'média',
  LOW: 'baixa',
  NONE: 'sem sinal de compra',
}

export interface ConversationInsights {
  needs: string[]
  questions: string[]
  objections: string[]
  buyIntent: BuyIntent
  interestProduct: string | null
  interestProductId: string | null
}

const LIST_MAX_ITEMS = 5
const ITEM_MAX_LENGTH = 160
const PRODUCT_MAX_LENGTH = 120

export const INSIGHTS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    needs: { type: 'array', items: { type: 'string' } },
    questions: { type: 'array', items: { type: 'string' } },
    objections: { type: 'array', items: { type: 'string' } },
    buyIntent: { type: 'string', enum: [...BUY_INTENTS] },
    interestProduct: { type: ['string', 'null'] },
  },
  required: [
    'needs',
    'questions',
    'objections',
    'buyIntent',
    'interestProduct',
  ],
  additionalProperties: false,
}

export function insightsSystemPrompt(productNames: string[]): string {
  const catalog =
    productNames.length > 0
      ? ` Catálogo de produtos da empresa: ${productNames.join('; ')}. Em interestProduct use o nome exato do catálogo quando o cliente falar de um deles; se for outro produto ou serviço, descreva-o em poucas palavras.`
      : ' Em interestProduct descreva em poucas palavras o produto ou serviço de interesse.'
  return `Você analisa uma conversa de atendimento comercial por WhatsApp e resume o que o CLIENTE disse. Responda só com JSON: {"needs": string[], "questions": string[], "objections": string[], "buyIntent": "HIGH"|"MEDIUM"|"LOW"|"NONE", "interestProduct": string|null}. needs = necessidades ou problemas que o cliente quer resolver; questions = dúvidas que ele fez; objections = objeções ou resistências (preço, prazo, concorrente, confiança, momento). Até ${LIST_MAX_ITEMS} itens curtos em cada lista, em português, sem inventar nada que o cliente não tenha dito. buyIntent: HIGH = pede preço/proposta/contratação ou quer fechar; MEDIUM = compara e avalia; LOW = só curiosidade; NONE = assunto sem relação com compra (ex.: suporte).${catalog}`
}

function cleanList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  const items: string[] = []
  for (const entry of value) {
    if (typeof entry !== 'string') continue
    const text = entry.replace(/\s+/g, ' ').trim()
    if (text) items.push(text.slice(0, ITEM_MAX_LENGTH))
    if (items.length === LIST_MAX_ITEMS) break
  }
  return items
}

export function parseInsightsResponse(
  content: string,
): ConversationInsights | null {
  try {
    const parsed = JSON.parse(content)
    if (!BUY_INTENTS.includes(parsed?.buyIntent)) return null
    const product =
      typeof parsed.interestProduct === 'string'
        ? parsed.interestProduct.replace(/\s+/g, ' ').trim()
        : ''
    return {
      needs: cleanList(parsed.needs),
      questions: cleanList(parsed.questions),
      objections: cleanList(parsed.objections),
      buyIntent: parsed.buyIntent,
      interestProduct: product ? product.slice(0, PRODUCT_MAX_LENGTH) : null,
      interestProductId: null,
    }
  } catch {
    return null
  }
}

export function matchCatalogProduct<T extends { id: string; name: string }>(
  name: string | null,
  catalog: T[],
): T | null {
  if (!name) return null
  const wanted = name.trim().toLowerCase()
  return catalog.find((p) => p.name.trim().toLowerCase() === wanted) ?? null
}

export function hasInsightsContent(insights: ConversationInsights): boolean {
  return (
    insights.needs.length > 0 ||
    insights.questions.length > 0 ||
    insights.objections.length > 0 ||
    insights.interestProduct !== null ||
    insights.buyIntent !== 'NONE'
  )
}

/** Lines appended to the hand-off notice: needs/questions/objections, intent and product. */
export function formatInsightsForNotification(
  insights: ConversationInsights,
): string {
  const lines: string[] = []
  if (insights.interestProduct) {
    lines.push(`Produto de interesse: ${insights.interestProduct}`)
  }
  lines.push(`Intenção de compra: ${BUY_INTENT_LABELS[insights.buyIntent]}`)
  if (insights.needs.length > 0) {
    lines.push(`Necessidades: ${insights.needs.join('; ')}`)
  }
  if (insights.questions.length > 0) {
    lines.push(`Dúvidas: ${insights.questions.join('; ')}`)
  }
  if (insights.objections.length > 0) {
    lines.push(`Objeções: ${insights.objections.join('; ')}`)
  }
  return lines.join('\n')
}
