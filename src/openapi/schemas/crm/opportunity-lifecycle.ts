import { z } from 'zod'
import { CRM_OPPORTUNITY_LOSS_REASONS } from '@/src/lib/crm-opportunity-loss-reason'
import { dto } from '../../common'

/** DTO da reabertura de oportunidade (`types/crm-opportunity.d.ts`). */

export const CrmOpportunityReopeningDTO = dto(
  'CrmOpportunityReopening',
  z.object({
    id: z.string(),
    opportunityId: z.string(),
    reason: z.string().meta({ description: 'Motivo informado na reabertura.' }),
    previousStageId: z.string().meta({
      description: 'Etapa perdida em que a oportunidade estava.',
    }),
    toStageId: z.string().meta({ description: 'Etapa aberta de destino.' }),
    previousLossReason: z.enum(CRM_OPPORTUNITY_LOSS_REASONS).nullable(),
    previousLossDetail: z.string().nullable(),
    reopenedById: z.string(),
    createdAt: z.iso.datetime(),
  }),
)
