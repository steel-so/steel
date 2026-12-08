import z from 'zod'

const FormatEnum = z.enum(['IN_PERSON', 'ONLINE'])

export const DEMO_DEFAULT_DURATION_MINUTES = 45

/** Demo scheduled from an opportunity. `endsAt` defaults to start + 45 min. */
export const CreateCrmDemoMeetingSchema = z
  .object({
    title: z.string().min(1).max(300).optional(),
    description: z.string().max(10_000).optional(),
    startsAt: z.coerce.date(),
    endsAt: z.coerce.date().optional(),
    attendees: z.array(z.email()).max(50).default([]),
    format: FormatEnum.default('ONLINE'),
    /** Video call link (online) or address (in person). */
    location: z.string().max(500).optional(),
    ownerId: z.string().min(1).optional(),
    /** Copied to the lead meeting record when the opportunity has a lead. */
    interestDetails: z.string().min(1).max(2000).optional(),
    identifiedNeed: z.string().min(1).max(2000).optional(),
  })
  .refine((dto) => !dto.endsAt || dto.endsAt > dto.startsAt, {
    message: 'O fim da demonstração deve ser depois do início',
    path: ['endsAt'],
  })

export type CreateCrmDemoMeetingDTO = z.infer<typeof CreateCrmDemoMeetingSchema>

export const UpdateCrmDemoMeetingSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('reschedule'),
      startsAt: z.coerce.date(),
      endsAt: z.coerce.date().optional(),
    })
    .refine((dto) => !dto.endsAt || dto.endsAt > dto.startsAt, {
      message: 'O fim da demonstração deve ser depois do início',
      path: ['endsAt'],
    }),
  z.object({ action: z.literal('cancel') }),
  z.object({ action: z.literal('complete') }),
])

export type UpdateCrmDemoMeetingDTO = z.infer<typeof UpdateCrmDemoMeetingSchema>

export const ListCrmDemoMeetingsSchema = z.object({
  opportunityId: z.string().optional(),
  leadId: z.string().optional(),
  status: z.enum(['SCHEDULED', 'DONE', 'CANCELED']).optional(),
})

export type ListCrmDemoMeetingsDTO = z.infer<typeof ListCrmDemoMeetingsSchema>
