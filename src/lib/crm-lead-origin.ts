export const LEAD_ORIGINS = [
  'Apollo',
  'Importação de arquivo',
  'Cadastro manual',
  'Landing Pages',
  'Formulário do site',
  'WhatsApp',
  'Instagram',
  'Facebook',
  'LinkedIn',
  'TikTok',
  'Google Ads',
  'Meta Ads',
  'Indicação',
] as const

export type LeadOrigin = (typeof LEAD_ORIGINS)[number]

const ALIASES: Record<string, LeadOrigin> = {
  integration: 'Cadastro manual',
  manual: 'Cadastro manual',
  csv: 'Importação de arquivo',
  import: 'Importação de arquivo',
  importacao: 'Importação de arquivo',
  'importacao csv': 'Importação de arquivo',
  arquivo: 'Importação de arquivo',
  'landing page': 'Landing Pages',
  landing: 'Landing Pages',
  form: 'Formulário do site',
  formulario: 'Formulário do site',
  site: 'Formulário do site',
  website: 'Formulário do site',
  google: 'Google Ads',
  adwords: 'Google Ads',
  meta: 'Meta Ads',
  'facebook ads': 'Meta Ads',
  'instagram ads': 'Meta Ads',
  indicacao: 'Indicação',
  referral: 'Indicação',
}

const fold = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()

const BY_FOLDED = new Map<string, LeadOrigin>([
  ...LEAD_ORIGINS.map((origin) => [fold(origin), origin] as const),
  ...Object.entries(ALIASES),
])

/**
 * Maps free text (legacy values, CSV cells, public form fields) to a
 * canonical origin; anything else comes back untouched so validation rejects
 * it.
 */
export function normalizeLeadOrigin(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw
  const folded = fold(raw)
  return (
    BY_FOLDED.get(folded) ??
    BY_FOLDED.get(folded.replace(/\s+(csv|xlsx?|planilha)$/, '')) ??
    (folded.startsWith('formulario') ? 'Formulário do site' : raw)
  )
}

/** Same as `normalizeLeadOrigin`, falling back for system callers. */
export function leadOriginOr(raw: unknown, fallback: LeadOrigin): LeadOrigin {
  const value = normalizeLeadOrigin(raw)
  return (LEAD_ORIGINS as readonly unknown[]).includes(value)
    ? (value as LeadOrigin)
    : fallback
}
