import { z } from 'zod'
import { CrmCampaignCustomerFiltersSchema } from '@/src/schemas/crm-customer-campaign.schema'
import { dto } from '../../common'

/**
 * DTOs das campanhas para clientes (`types/crm-customer-campaign.d.ts`):
 * filtros da fonte "Clientes", presets de recuperação e métricas de
 * recuperação da campanha.
 */

export const CrmCampaignCustomerFiltersDTO = dto(
  'CrmCampaignCustomerFilters',
  CrmCampaignCustomerFiltersSchema.meta({
    description:
      'Filtros da fonte "Clientes" do público (todos restringem; objeto vazio = todos os clientes). `atRisk` mantém clientes ativos sem atividade há `noActivityDays` (padrão 60) ou com contrato vencido e nenhum contrato ativo.',
  }),
)

export const CrmCustomerCampaignPresetDTO = dto(
  'CrmCustomerCampaignPreset',
  z.object({
    id: z.enum(['winback-inactive', 'winback-expired-contract', 'at-risk']),
    name: z.string(),
    description: z.string(),
    filters: CrmCampaignCustomerFiltersSchema,
    emailSubject: z.string(),
    whatsappDelayHours: z.number().int(),
    maxAttemptsPerLead: z.number().int(),
  }),
)

export const CrmCustomerCampaignCreatedDTO = dto(
  'CrmCustomerCampaignCreated',
  z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
    whatsappEnabled: z.boolean().meta({
      description:
        'O WhatsApp só é ligado quando o workspace tem uma conexão Z-API conectada.',
    }),
  }),
)

export const CrmCampaignRecoveryDTO = dto(
  'CrmCampaignRecovery',
  z.object({
    enrolled: z.number().int().meta({
      description:
        'Clientes dentro da campanha (retrato do público no lançamento + inscritos pela recuperação automática).',
    }),
    wereInactive: z.number().int().meta({
      description: 'Dos inscritos, quantos estavam inativos ao entrar.',
    }),
    recovered: z.number().int(),
    reactivated: z.number().int().meta({
      description:
        'Estavam inativos ao entrar e voltaram a ativos depois da inscrição.',
    }),
    wonDeal: z.number().int().meta({
      description: 'Tiveram um negócio ganho depois da inscrição.',
    }),
    rate: z.number().nullable().meta({
      description: 'recuperados ÷ inscritos (0 a 1); nulo sem clientes.',
    }),
    customers: z.array(
      z.object({
        customerId: z.string(),
        name: z.string(),
        reasons: z.array(z.enum(['REACTIVATED', 'WON_DEAL'])),
        recoveredAt: z.iso.datetime(),
      }),
    ),
  }),
)
