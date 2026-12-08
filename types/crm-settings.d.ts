import type { CrmLeadOpenStage } from '@/src/schemas/crm-settings.schema'

export interface CrmSettingsDTO {
  workspaceId: string
  /** Etapa para onde um lead perdido volta ao ser reaberto. */
  leadReopenStage: CrmLeadOpenStage
  /** Validade padrão (dias) das propostas novas. */
  proposalValidityDays: number
  /** Avisar o responsável por e-mail quando a proposta expira. */
  notifyProposalExpiry: boolean
  /** Avisos de metas comerciais ligados (padrão: sim). */
  goalNotificationsEnabled: boolean
  /** Percentuais de atingimento que disparam aviso (padrão 50, 80, 100). */
  goalAlertThresholds: number[]
  /** Copia OWNER/ADMIN nos avisos de meta dos vendedores. */
  goalNotifyManagers: boolean
  /** `true` enquanto a workspace nunca salvou configurações (valores padrão). */
  isDefault: boolean
  updatedById: string | null
  updatedAt: string | null
}
