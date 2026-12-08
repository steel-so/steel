const OPT_OUT = /\bnao\s+(quero|tenho\s+interesse|preciso)\b/

const INTENT_PATTERNS: RegExp[] = [
  /\bquanto\s+(custa|fica|sai|e\s+o)\b/,
  /\bqual\s+(e\s+)?(o\s+)?(preco|valor)\b/,
  /\b(precos?|orcamento|tabela\s+de\s+precos?)\b/,
  /\bproposta\s+comercial\b/,
  /\b(quero|gostaria\s+de|preciso\s+de)\s+(uma\s+)?(proposta|demonstracao|demo|orcamento)\b/,
  /\b(demonstracao|demo)\b/,
  /\b(contratar|comprar|assinar\s+o\s+plano|fechar\s+(o\s+)?negocio)\b/,
  /\btenho\s+interesse\s+(em|no|na)\b/,
]

const MEETING_TITLE = /\b(demo|demonstracao|reuniao|apresentacao)\b/

function normalize(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

/**
 * Conservative keyword detector for buying intent in a message written by a
 * customer (price, proposal, demo, purchase). A refusal wins over any keyword.
 */
export function hasCommercialIntent(text: string | null | undefined): boolean {
  if (!text) return false
  const normalized = normalize(text)
  if (OPT_OUT.test(normalized)) return false
  return INTENT_PATTERNS.some((pattern) => pattern.test(normalized))
}

/** Tasks and calendar events have no kind: the title says if it is a demo. */
export function isDemoMeetingTitle(title: string | null | undefined): boolean {
  return title ? MEETING_TITLE.test(normalize(title)) : false
}
