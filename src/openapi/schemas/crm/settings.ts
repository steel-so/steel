import { z } from 'zod'
import { CRM_LEAD_STAGES } from '@/src/lib/crm-funnel'
import {
  CrmFunnelAutomationEventEnum,
  CrmLeadOpenStageEnum,
  CrmOwnerStrategyEnum,
  CrmReportsMemberVisibilityEnum,
} from '@/src/schemas/crm-settings.schema'
import { dto } from '../../common'

/** DTOs de configurações e membros do CRM (`types/crm-settings.d.ts`, `types/crm-member.d.ts`). */

export const CrmSettingsDTO = dto(
  'CrmSettings',
  z.object({
    workspaceId: z.string(),
    leadReopenStage: CrmLeadOpenStageEnum.meta({
      description: 'Etapa para onde um lead perdido volta ao ser reaberto.',
    }),
    proposalValidityDays: z.number().int().meta({
      description: 'Validade padrão (dias) das propostas novas.',
      example: 15,
    }),
    notifyProposalExpiry: z.boolean().meta({
      description: 'Avisar o responsável por e-mail quando a proposta expira.',
    }),
    opportunityOwnerStrategy: z.array(CrmOwnerStrategyEnum).meta({
      description:
        'Regras de atribuição do responsável de oportunidades novas, em ordem de prioridade (`PORTFOLIO`, `PRODUCT`, `ROUND_ROBIN`); a primeira que resolve um responsável vence. Vazio = só manual.',
    }),
    opportunityOwnerPool: z.array(z.string()).meta({
      description: 'Usuários elegíveis ao rodízio (`ROUND_ROBIN`).',
    }),
    customerInactiveAfterDays: z.number().int().meta({
      description:
        'Dias sem contrato ativo nem atividade até o cliente ficar inativo (7 a 730).',
      example: 90,
    }),
    funnelAutomationEnabled: z.boolean().meta({
      description:
        'Funil automático ligado: eventos (clique, agendamento, proposta…) movem o lead de etapa.',
    }),
    funnelAutomationMaxStage: z.enum(CRM_LEAD_STAGES).meta({
      description:
        'Etapa mais adiante que a automação alcança sozinha. `WON` e `LOST` só são alcançadas se o gestor subir o limite até elas.',
    }),
    funnelAutomationDisabledEvents: z.array(CrmFunnelAutomationEventEnum).meta({
      description: 'Eventos de automação desligados pelo gestor.',
    }),
    funnelAutomationMaxPerLeadPerDay: z.number().int().meta({
      description: 'Teto de movimentos automáticos por lead em 24 horas.',
      example: 5,
    }),
    funnelNotifyOwner: z.boolean().meta({
      description:
        'Avisar o responsável (e os gestores) quando a automação move um lead.',
    }),
    goalNotificationsEnabled: z.boolean().meta({
      description: 'Liga/desliga todos os avisos de metas comerciais.',
    }),
    goalAlertThresholds: z.array(z.number().int()).meta({
      description:
        'Percentuais de atingimento que disparam aviso, uma vez por meta e período. O 100% (meta concluída) sempre avisa.',
      example: [50, 80, 100],
    }),
    goalNotifyManagers: z.boolean().meta({
      description: 'Copia OWNER/ADMIN nos avisos de meta dos vendedores.',
    }),
    customerWinbackEnabled: z.boolean().meta({
      description:
        'Quando ligado, o cliente que vira inativo (manualmente ou pela rotina diária) entra na campanha de recuperação `customerWinbackCampaignId`, uma vez por cliente e campanha.',
    }),
    customerWinbackCampaignId: z.string().nullable().meta({
      description:
        'Campanha de relacionamento que recebe os clientes inativados. Precisa estar em andamento (agendada, enviando, pausada ou concluída) para receber.',
    }),
    renewalLeadDays: z.number().int().meta({
      description:
        'Dias antes do vencimento em que o worker abre a oportunidade de renovação do contrato (7 a 365).',
      example: 60,
    }),
    renewalAutoCreateOpportunity: z.boolean().meta({
      description:
        'Abrir a oportunidade de renovação automaticamente. Só OWNER/ADMIN alteram.',
    }),
    workflowRunRetentionDays: z.number().int().meta({
      description:
        'Dias que o histórico de execuções das automações é mantido; uma rotina diária apaga as execuções mais antigas. Padrão 90.',
      example: 90,
    }),
    reportsMemberVisibility: CrmReportsMemberVisibilityEnum.meta({
      description:
        'O que um MEMBER vê nos relatórios comerciais (Desempenho comercial): `OWN` só a própria linha (padrão) ou `ALL` a de toda a equipe. OWNER/ADMIN sempre veem todos. Só OWNER/ADMIN alteram.',
    }),
    isDefault: z.boolean().meta({
      description:
        '`true` enquanto o workspace nunca salvou configurações (valores padrão).',
    }),
    updatedById: z.string().nullable(),
    updatedAt: z.iso.datetime().nullable(),
  }),
)

export const CrmMemberDTO = dto(
  'CrmMember',
  z
    .object({
      id: z.string().meta({ example: 'ckv9x2p0h0000us7d3k1e5abc' }),
      name: z.string().meta({ example: 'Maria Souza' }),
      email: z.string().meta({ example: 'maria@acme.com.br' }),
      image: z.string().nullable(),
    })
    .meta({ description: 'Membro do workspace, para atribuição no CRM.' }),
)

export const CrmRetentionSettingsDTO = dto(
  'CrmRetentionSettings',
  z.object({
    workspaceId: z.string(),
    onDetractor: z.boolean().meta({
      description:
        'Uma resposta detratora (NPS/CSAT) cria uma tarefa de retenção para o responsável da conta.',
    }),
    onHealthDrop: z.boolean().meta({
      description:
        'Uma queda de saúde do cliente cria uma tarefa de retenção para o responsável da conta.',
    }),
    onSlaBreach: z.boolean().meta({
      description:
        'Um SLA violado no ServiceDesk, de um cliente que é uma empresa do CRM, cria uma tarefa de retenção para o responsável da conta.',
    }),
    createOpportunity: z.boolean().meta({
      description: 'Abre também uma oportunidade de retenção.',
    }),
    taskDueDays: z.number().int().meta({
      description: 'Prazo da tarefa, em dias.',
      example: 2,
    }),
    isDefault: z.boolean().meta({
      description:
        '`true` enquanto o workspace nunca salvou as regras (valores padrão).',
    }),
    updatedById: z.string().nullable(),
    updatedAt: z.iso.datetime().nullable(),
  }),
)
