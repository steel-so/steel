import { z } from 'zod'
import { dto } from '../../common'

const ref = z.object({ id: z.string(), name: z.string() })

export const CrmLeadLinksDTO = dto(
  'CrmLeadLinks',
  z.object({
    company: ref.nullable(),
    person: ref.nullable(),
    opportunities: z.array(
      ref.extend({
        amount: z.number().nullable(),
        stageName: z.string(),
        pipelineName: z.string(),
        closeDate: z.string().nullable(),
        probability: z.number(),
        weightedAmount: z.number(),
      }),
    ),
    proposals: z.array(
      ref.extend({
        status: z.enum([
          'DRAFT',
          'SENT',
          'VIEWED',
          'ACCEPTED',
          'REJECTED',
          'EXPIRED',
        ]),
      }),
    ),
    campaigns: z.array(
      ref.extend({
        emailStatus: z.string(),
        whatsappStatus: z.string(),
        converted: z.boolean(),
      }),
    ),
    interestProducts: z.array(ref),
    notes: z.object({
      total: z.number().int(),
      latest: z.array(
        z.object({
          id: z.string(),
          title: z.string().nullable(),
          preview: z.string().nullable(),
          createdAt: z.string(),
        }),
      ),
    }),
    score: z.object({ total: z.number().int(), events: z.number().int() }),
    origin: z.object({
      formName: z.string().nullable(),
      adHeadline: z.string().nullable(),
      adSourceType: z.string().nullable(),
    }),
  }),
)

export const CrmLeadLinkOptionDTO = dto(
  'CrmLeadLinkOption',
  z.object({
    id: z.string(),
    label: z.string(),
    hint: z.string().nullable(),
  }),
)
