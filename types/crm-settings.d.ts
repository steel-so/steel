import type { CrmLeadStageValue } from '@/src/lib/crm-funnel'
import type {
  CrmLeadOpenStage,
  CrmOwnerStrategy,
  CrmReportsMemberVisibility,
} from '@/src/schemas/crm-settings.schema'

export interface CrmSettingsDTO {
  workspaceId: string
  /** Etapa para onde um lead perdido volta ao ser reaberto. */
  leadReopenStage: CrmLeadOpenStage
  /** Validade padrão (dias) das propostas novas. */
  proposalValidityDays: number
  /** Avisar o responsável por e-mail quando a proposta expira. */
  notifyProposalExpiry: boolean
  /** Regras de atribuição de responsável, em ordem; vazio = só manual. */
  opportunityOwnerStrategy: CrmOwnerStrategy[]
  /** Usuários elegíveis ao rodízio. */
  opportunityOwnerPool: string[]
  /** Dias sem contrato ativo nem atividade até o cliente ficar inativo. */
  customerInactiveAfterDays: number
  /** Funil automático ligado: eventos (clique, agendamento…) movem o lead. */
  funnelAutomationEnabled: boolean
  /** Etapa mais adiante que a automação alcança sozinha. */
  funnelAutomationMaxStage: CrmLeadStageValue
  /** Eventos de automação desligados pelo gestor. */
  funnelAutomationDisabledEvents: string[]
  /** Teto de movimentos automáticos por lead em 24 horas. */
  funnelAutomationMaxPerLeadPerDay: number
  /** Avisar o responsável quando a automação move um lead. */
  funnelNotifyOwner: boolean
  /** Avisos de metas comerciais ligados (padrão: sim). */
  goalNotificationsEnabled: boolean
  /** Percentuais de atingimento que disparam aviso (padrão 50, 80, 100). */
  goalAlertThresholds: number[]
  /** Copia OWNER/ADMIN nos avisos de meta dos vendedores. */
  goalNotifyManagers: boolean
  /** Cliente que vira inativo entra na campanha de recuperação escolhida. */
  customerWinbackEnabled: boolean
  /** Campanha de relacionamento da recuperação (`null` = nenhuma). */
  customerWinbackCampaignId: string | null
  /** Dias antes do vencimento em que a renovação do contrato vira oportunidade. */
  renewalLeadDays: number
  /** Abrir a oportunidade de renovação automaticamente. */
  renewalAutoCreateOpportunity: boolean
  /** Dias que o histórico de execuções das automações é mantido. */
  workflowRunRetentionDays: number
  /** O que um membro vê nos relatórios comerciais: só a própria linha ou a de todos. */
  reportsMemberVisibility: CrmReportsMemberVisibility
  /** `true` enquanto a workspace nunca salvou configurações (valores padrão). */
  isDefault: boolean
  updatedById: string | null
  updatedAt: string | null
}
