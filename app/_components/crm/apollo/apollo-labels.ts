import {
  APOLLO_EMAIL_STATUSES,
  APOLLO_EMPLOYEE_RANGES,
  APOLLO_SENIORITIES,
} from '@/src/lib/integrations/apollo'
import type { ApolloSearchFiltersDTO } from '@/src/schemas/crm-apollo.schema'
import type { CrmApolloImportStatusDTO } from '@/types/crm-apollo'

/** pt-BR copy of the Apollo import UI (labels live next to the pure catalog). */

export const SENIORITY_OPTIONS = APOLLO_SENIORITIES
export const EMPLOYEE_RANGE_OPTIONS = APOLLO_EMPLOYEE_RANGES
export const EMAIL_STATUS_OPTIONS = APOLLO_EMAIL_STATUSES

export const LOCATION_OPTIONS = [
  'Brazil',
  'São Paulo, Brazil',
  'Rio de Janeiro, Brazil',
  'Minas Gerais, Brazil',
  'Paraná, Brazil',
  'Santa Catarina, Brazil',
  'Rio Grande do Sul, Brazil',
  'Bahia, Brazil',
  'Pernambuco, Brazil',
  'Ceará, Brazil',
  'Goiás, Brazil',
  'Distrito Federal, Brazil',
  'Campinas, São Paulo, Brazil',
  'Curitiba, Paraná, Brazil',
  'Belo Horizonte, Minas Gerais, Brazil',
  'Porto Alegre, Rio Grande do Sul, Brazil',
  'Florianópolis, Santa Catarina, Brazil',
  'Brasília, Distrito Federal, Brazil',
  'United States',
  'Portugal',
] as const

export const KEYWORD_OPTIONS = [
  'telecom',
  'ISP',
  'SaaS',
  'fibra óptica',
  'provedor de internet',
  'cloud',
  'software',
  'tecnologia',
  'varejo',
  'logística',
  'saúde',
  'educação',
  'financeiro',
  'indústria',
  'agronegócio',
] as const

export type ApolloContactMode = 'ALL' | 'EMAIL' | 'PHONE'

export const EMPTY_FILTERS: ApolloSearchFiltersDTO = {
  personTitles: [],
  includeSimilarTitles: true,
  seniorities: [],
  personLocations: [],
  organizationLocations: [],
  organizationDomains: [],
  employeeRanges: [],
  keywords: '',
  emailStatuses: [],
  organizationNaicsCodes: [],
  organizationSicCodes: [],
}

export const IMPORT_STATUS_LABELS: Record<CrmApolloImportStatusDTO, string> = {
  QUEUED: 'Na fila',
  RUNNING: 'Importando',
  DONE: 'Concluída',
  FAILED: 'Falhou',
  PAUSED_RATE_LIMIT: 'Pausada pelo limite da Apollo',
}

export const IMPORT_STATUS_VARIANT: Record<
  CrmApolloImportStatusDTO,
  'default' | 'secondary' | 'destructive' | 'outline'
> = {
  QUEUED: 'outline',
  RUNNING: 'secondary',
  DONE: 'default',
  FAILED: 'destructive',
  PAUSED_RATE_LIMIT: 'outline',
}

/** Company/email-only note shown wherever an import can be started. */
export const WHATSAPP_NOTE =
  'Leads da Apollo são contatos frios. Antes de campanhas por e-mail ou WhatsApp, a workspace responde pela base legal (LGPD) e pela política de templates da Meta; o descadastro é respeitado nos dois canais.'

export const MAX_IMPORT = 1000

export function pluralize(count: number, one: string, many: string): string {
  return `${count.toLocaleString('pt-BR')} ${count === 1 ? one : many}`
}

/** Badge on a row whose person already became a lead in this workspace. */
export const ALREADY_IMPORTED_BADGE = 'já na plataforma'

/** Shown next to a row when the user checks an already-imported person by hand. */
export function alreadyImportedWarning(hasMailingList: boolean): string {
  return `Já está na plataforma: não gasta crédito e o lead não é recriado${
    hasMailingList ? ', mas será adicionado à lista escolhida' : ''
  }.`
}

/** Summary above the table; these people start unchecked and are skipped by "select all". */
export function alreadyImportedSummary(count: number): string {
  return `${pluralize(count, 'pessoa nesta página já está na plataforma', 'pessoas nesta página já estão na plataforma')} (desmarcadas por padrão).`
}

const DATE_TIME = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Sao_Paulo',
})

export function formatDateTime(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '—' : DATE_TIME.format(date)
}

/** pt-BR explanation for each skip reason recorded by the import runner. */
export const SKIP_REASON_LABELS: Record<string, string> = {
  no_email:
    'Sem e-mail utilizável (a Apollo cobra o enriquecimento mesmo assim)',
  opted_out: 'Pediu descadastro (LGPD)',
  already_imported: 'Já importado antes',
  duplicate_lead: 'Já existe um lead com esse e-mail',
  no_phone_yet:
    'Aguardando telefone; o lead só é criado se a Apollo entregar um número',
  not_found: 'A Apollo não encontrou a pessoa',
}
