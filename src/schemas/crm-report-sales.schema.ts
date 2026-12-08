import z from 'zod'
import { CRM_LEAD_STAGES } from '@/src/lib/crm-funnel'
import { GOAL_TIME_ZONE } from '@/src/lib/crm-goals/period'
import type { ReportFilters } from '@/src/lib/crm-reports/types'
import { addDayKey, localDayStart } from '@/src/lib/productivity/period'

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 24 * 60 * 60 * 1000
export const SALES_REPORT_DEFAULT_DAYS = 30
const MAX_LIST = 100

/** `YYYY-MM-DD` is a civil day in São Paulo (the end is inclusive); a full ISO instant is used as is. */
function boundary(value: string, edge: 'start' | 'end'): Date | null {
  if (DAY_KEY.test(value)) {
    const key = edge === 'start' ? value : addDayKey(value, 1)
    const date = localDayStart(key, GOAL_TIME_ZONE)
    return Number.isNaN(date.getTime()) ? null : date
  }
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

const list = <T extends z.ZodType<unknown, string>>(item: T) =>
  z
    .string()
    .transform((value) =>
      value
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean),
    )
    .pipe(z.array(item).max(MAX_LIST))
    .optional()

/** Query of `GET .../crm/reports/sales-performance`; lists are comma-separated. */
export const SalesReportQuerySchema = z
  .object({
    from: z.string().optional(),
    to: z.string().optional(),
    campaignIds: list(z.string().min(1)),
    origins: list(z.string().min(1)),
    productIds: list(z.string().min(1)),
    segments: list(z.string().min(1)),
    channels: list(z.enum(['EMAIL', 'WHATSAPP'])),
    userIds: list(z.string().min(1)),
    teamIds: list(z.string().min(1)),
    stages: list(z.enum(CRM_LEAD_STAGES)),
    temperatures: list(z.enum(['COLD', 'WARM', 'HOT'])),
    states: list(z.string().min(1)),
    customerStatus: list(z.enum(['ACTIVE', 'INACTIVE'])),
  })
  .transform((query, ctx): ReportFilters => {
    const now = new Date()
    const to = query.to ? boundary(query.to, 'end') : now
    const from = query.from
      ? boundary(query.from, 'start')
      : to && new Date(to.getTime() - SALES_REPORT_DEFAULT_DAYS * DAY_MS)
    if (!from || !to) {
      ctx.addIssue({ code: 'custom', message: 'Período inválido' })
      return z.NEVER
    }
    if (from >= to) {
      ctx.addIssue({
        code: 'custom',
        path: ['from'],
        message: 'O início do período deve ser anterior ao fim',
      })
      return z.NEVER
    }
    const { from: _from, to: _to, ...rest } = query
    const filters: ReportFilters = { from, to }
    for (const [key, value] of Object.entries(rest)) {
      if (value?.length) {
        ;(filters as unknown as Record<string, unknown>)[key] = value
      }
    }
    return filters
  })

export type SalesReportQueryDTO = z.input<typeof SalesReportQuerySchema>
