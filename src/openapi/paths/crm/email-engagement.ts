import { z } from 'zod'
import { ListCrmCampaignLinkClicksQuerySchema } from '@/src/schemas/crm-campaign.schema'
import { dto } from '../../common'
import type { ErrorEntry, RouteConfig } from '../../registry'
import { CRM_ERRORS, crmAccess, describe } from './shared'

/**
 * CRM · Engajamento de e-mail: auditoria dos cliques nos links de uma
 * campanha e a taxa de cliques de tudo o que foi enviado.
 */

const CAMPAIGN_NOT_FOUND: ErrorEntry = {
  code: 'CRM_CAMPAIGN_NOT_FOUND',
  when: 'Campanha inexistente no workspace',
}

const ClickItemDTO = dto(
  'CrmCampaignLinkClick',
  z.object({
    id: z.string(),
    recipientId: z.string(),
    name: z.string(),
    email: z.string().nullable(),
    url: z.string().meta({ description: 'Link clicado.' }),
    clickedAt: z.iso.datetime(),
    ipAddress: z.string().nullable(),
    userAgent: z.string().nullable(),
  }),
)

const ClickPageDTO = dto(
  'CrmCampaignLinkClickPage',
  z.object({
    items: z.array(ClickItemDTO),
    total: z.number().int(),
    page: z.number().int(),
    pageSize: z.number().int(),
  }),
)

const clickRate = () =>
  z.object({
    delivered: z.number().int(),
    clicked: z.number().int().meta({
      description: 'Destinatários que clicaram pelo menos uma vez.',
    }),
    ratePercent: z.number().nullable().meta({
      description:
        'Clicados ÷ entregues, em %, com uma casa decimal; `null` quando nada foi entregue.',
    }),
  })

const EmailClickRateDTO = dto(
  'CrmEmailClickRate',
  z.object({
    total: clickRate(),
    campaigns: clickRate(),
    newsletters: clickRate(),
  }),
)

export const crmEmailEngagementRoutes: RouteConfig[] = [
  {
    method: 'get',
    path: '/workspaces/{id}/crm/campaigns/{campaignId}/link-clicks',
    tags: ['CRM · Campanhas'],
    summary: 'Cliques nos links da campanha',
    description: describe(
      'Auditoria dos links do e-mail: quem clicou em qual link e quando, do mais novo para o mais antigo, paginada. `url` filtra por um link.',
      crmAccess('email', 'VIEW'),
    ),
    params: { campaignId: 'ID da campanha.' },
    query: ListCrmCampaignLinkClicksQuerySchema,
    responses: {
      200: { description: 'Página de cliques.', schema: ClickPageDTO },
    },
    errors: [...CRM_ERRORS, CAMPAIGN_NOT_FOUND],
  },
  {
    method: 'get',
    path: '/workspaces/{id}/crm/email-click-rate',
    tags: ['CRM · E-mail marketing'],
    summary: 'Taxa de cliques dos e-mails',
    description: describe(
      'Taxa de cliques (clicados ÷ entregues, em %) das campanhas, das newsletters e dos dois juntos.',
      crmAccess('email', 'VIEW'),
    ),
    responses: {
      200: { description: 'Taxas de clique.', schema: EmailClickRateDTO },
    },
    errors: CRM_ERRORS,
  },
]
