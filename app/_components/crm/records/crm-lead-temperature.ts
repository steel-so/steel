import { LEAD_STAGES } from '@/app/_components/crm/crm-lead-stage'
import type { CrmLeadStageDTO } from '@/types/crm-lead'

export type LeadTemperature = 'cold' | 'warm' | 'hot'

export const TEMPERATURE_LABELS: Record<LeadTemperature, string> = {
  cold: 'Frio',
  warm: 'Morno',
  hot: 'Quente',
}

export const TEMPERATURE_BAR: Record<LeadTemperature, string> = {
  cold: 'bg-sky-500',
  warm: 'bg-amber-500',
  hot: 'bg-rose-500',
}

export const TEMPERATURE_TEXT: Record<LeadTemperature, string> = {
  cold: 'text-sky-600',
  warm: 'text-amber-600',
  hot: 'text-rose-600',
}

export const clampScore = (score: number) =>
  Math.min(100, Math.max(0, Math.round(score)))

export function leadTemperature(score: number): LeadTemperature {
  const value = clampScore(score)
  return value >= 70 ? 'hot' : value >= 40 ? 'warm' : 'cold'
}

/** Pipeline progress: the lead's position among the ten funnel stages. */
export function leadProgress(stage: CrmLeadStageDTO): number {
  return Math.round(
    (LEAD_STAGES.indexOf(stage) / (LEAD_STAGES.length - 1)) * 100,
  )
}
