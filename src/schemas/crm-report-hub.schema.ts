import z from 'zod'

export const CRM_REPORT_RESPONSE_FORMATS = [
  'json',
  'csv',
  'xlsx',
  'pdf',
] as const

export const CrmReportRunQuerySchema = z.object({
  format: z.enum(CRM_REPORT_RESPONSE_FORMATS).default('json'),
})

export const DuplicateCrmReportEntrySchema = z.object({
  name: z.string().trim().min(1, 'Dê um nome ao relatório').max(80).optional(),
})

export type DuplicateCrmReportEntryDTO = z.infer<
  typeof DuplicateCrmReportEntrySchema
>

/** Flat record of the URL filter params (`period`, `from`, `campaignIds`...). */
export const SaveCrmReportViewSchema = z.object({
  filters: z.record(z.string().max(40), z.string().max(2000)),
})

export type SaveCrmReportViewDTO = z.infer<typeof SaveCrmReportViewSchema>
