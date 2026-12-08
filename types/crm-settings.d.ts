import type {
  CrmLeadOpenStage,
  CrmOwnerStrategy,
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
  /** Cliente que vira inativo entra na campanha de recuperação escolhida. */
  customerWinbackEnabled: boolean
  /** Campanha de relacionamento da recuperação (`null` = nenhuma). */
  customerWinbackCampaignId: string | null
  /** `true` enquanto a workspace nunca salvou configurações (valores padrão). */
  isDefault: boolean
  updatedById: string | null
  updatedAt: string | null
}
