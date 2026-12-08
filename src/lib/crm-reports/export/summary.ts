import { LEAD_TEMPERATURE_LABELS } from '@/src/lib/crm-lead-signals'
import { toDayKey } from '@/src/lib/crm-reports/filters'
import type { ReportFilters, ReportResult } from '@/src/lib/crm-reports/types'

const FILTER_LABELS: Record<string, string> = {
  campaignIds: 'Campanhas',
  origins: 'Origens',
  productIds: 'Produtos',
  segments: 'Segmentos',
  channels: 'Canais',
  userIds: 'Responsáveis',
  teamIds: 'Equipes',
  stages: 'Etapas',
  temperatures: 'Temperaturas',
  states: 'Estados',
  customerStatus: 'Status do cliente',
}

const VALUE_LABELS: Record<string, string> = {
  EMAIL: 'E-mail',
  WHATSAPP: 'WhatsApp',
  ...LEAD_TEMPERATURE_LABELS,
  ACTIVE: 'Ativo',
  INACTIVE: 'Inativo',
}

function brDay(date: Date): string {
  const [year, month, day] = toDayKey(date).split('-')
  return `${day}/${month}/${year}`
}

/**
 * Human-readable filters for the filters sheet, the PDF and the screen.
 * `names` maps ids (campaigns, users, teams, products) to display names;
 * an id without a name is shown as is.
 */
export function describeReportFilters(
  filters: ReportFilters,
  names: Record<string, string> = {},
): { label: string; value: string }[] {
  const lines = [
    {
      label: 'Período',
      value: `${brDay(new Date(filters.from))} a ${brDay(new Date(filters.to))}`,
    },
  ]
  for (const [key, label] of Object.entries(FILTER_LABELS)) {
    const list = (filters as unknown as Record<string, string[] | undefined>)[
      key
    ]
    if (!list || list.length === 0) continue
    lines.push({
      label,
      value: list.map((id) => names[id] ?? VALUE_LABELS[id] ?? id).join(', '),
    })
  }
  return lines
}

/** `campanhas-20261208` style base name for downloads. */
export function reportFileBase(result: ReportResult): string {
  const day = toDayKey(new Date(result.generatedAt)).replaceAll('-', '')
  return `relatorio-${result.id}-${day}`
}
