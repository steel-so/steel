import { CRM_LEAD_STAGE_LABELS, CRM_LEAD_STAGES } from '@/src/lib/crm-funnel'
import type { CrmLeadStageDTO } from '@/types/crm-lead'

/** As etapas do funil de vendas, na ordem. */
export const LEAD_STAGES: CrmLeadStageDTO[] = [...CRM_LEAD_STAGES]

export const STAGE_STYLES: Record<CrmLeadStageDTO, string> = {
  RECEIVED: 'bg-blue-500/15 text-blue-600',
  QUALIFIED: 'bg-emerald-500/15 text-emerald-600',
  IN_SERVICE: 'bg-amber-500/15 text-amber-600',
  DEMO_SCHEDULED: 'bg-violet-500/15 text-violet-600',
  DEMO_DONE: 'bg-purple-500/15 text-purple-600',
  PROPOSAL_SENT: 'bg-orange-500/15 text-orange-600',
  NEGOTIATION: 'bg-cyan-500/15 text-cyan-600',
  AWAITING_APPROVAL: 'bg-yellow-500/15 text-yellow-700',
  WON: 'bg-green-500/15 text-green-600',
  LOST: 'bg-rose-500/15 text-rose-600',
}

export const STAGE_LABELS: Record<CrmLeadStageDTO, string> =
  CRM_LEAD_STAGE_LABELS

/** O arraste move o lead para qualquer etapa (movimento manual, gravado no
 * histórico do lead); soltar na própria etapa não faz nada. */
export function canDragLeadTo(from: CrmLeadStageDTO, to: CrmLeadStageDTO) {
  return from !== to
}
