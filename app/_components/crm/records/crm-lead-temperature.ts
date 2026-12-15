import { LEAD_STAGES } from '@/app/_components/crm/crm-lead-stage'
import { LEAD_TEMPERATURE_LABELS } from '@/src/lib/crm-lead-signals'
import type { CrmLeadStageDTO, CrmLeadTemperatureDTO } from '@/types/crm-lead'

export const TEMPERATURES: CrmLeadTemperatureDTO[] = [
  'COLD',
  'WARM',
  'HOT',
  'QUALIFIED',
]

export const TEMPERATURE_LABELS: Record<CrmLeadTemperatureDTO, string> =
  LEAD_TEMPERATURE_LABELS

export const TEMPERATURE_BAR: Record<CrmLeadTemperatureDTO, string> = {
  COLD: 'bg-sky-500',
  WARM: 'bg-amber-500',
  HOT: 'bg-rose-500',
  QUALIFIED: 'bg-emerald-500',
}

export const TEMPERATURE_TEXT: Record<CrmLeadTemperatureDTO, string> = {
  COLD: 'text-sky-600',
  WARM: 'text-amber-600',
  HOT: 'text-rose-600',
  QUALIFIED: 'text-emerald-600',
}

export const clampScore = (score: number) =>
  Math.min(100, Math.max(0, Math.round(score)))

/**
 * Pipeline progress of a lead: its position among the funnel stages. A won
 * lead is complete (100). A lost lead has no meaningful progress, since the
 * stage it was lost at is not stored on the lead, so it returns null and the
 * list shows a dash instead of a misleading bar.
 */
export function leadProgress(stage: CrmLeadStageDTO): number | null {
  if (stage === 'WON') return 100
  if (stage === 'LOST') return null
  return Math.round(
    (LEAD_STAGES.indexOf(stage) / (LEAD_STAGES.length - 1)) * 100,
  )
}

/** What each lead measure means, so the score is not read as a percentage. */
export const SCORE_HINT =
  'Pontos acumulados não têm teto. O Progresso é a etapa do funil e a Temperatura é o interesse do lead.'
