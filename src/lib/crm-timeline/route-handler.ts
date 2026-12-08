import type { NextRequest } from 'next/server'
import { z } from 'zod'
import { getAuthSession } from '@/src/lib/auth-session'
import { queryObject } from '@/src/lib/query-object'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import {
  handleError,
  standardError,
  successResponse,
} from '@/utils/http-response'
import { CrmTimelineService, type TimelineEntity } from './service'
import { TIMELINE_CATEGORIES, TIMELINE_MAX_LIMIT, type TimelineEntityType } from './types'

const Day = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Data inválida')

/** Query string of every `.../timeline` route. */
export const TimelineQuerySchema = z.object({
  /** Comma-separated categories. */
  categories: z
    .string()
    .optional()
    .transform((value) => (value ? value.split(',').filter(Boolean) : []))
    .pipe(z.array(z.enum(TIMELINE_CATEGORIES))),
  from: Day.optional(),
  to: Day.optional(),
  actor: z.string().trim().max(64).optional(),
  cursor: z.string().max(300).optional(),
  limit: z.coerce.number().int().min(1).max(TIMELINE_MAX_LIMIT).optional(),
  format: z.enum(['json', 'csv']).default('json'),
  /** Customers only: the customer is a company or a person. */
  kind: z.enum(['COMPANY', 'PERSON']).optional(),
})
export type TimelineQuery = z.infer<typeof TimelineQuerySchema>

type Params = { params: Promise<Record<string, string>> }

/** Date-only `to` covers the whole day. */
function endOfDay(value: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T23:59:59.999-03:00`)
    : new Date(value)
}

function startOfDay(value: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00-03:00`)
    : new Date(value)
}

/**
 * GET handler shared by the lead, person, company, opportunity and customer
 * timeline routes: session, rate limit, query validation, then the service
 * (which owns the module access check).
 */
export function timelineGetHandler(
  type: TimelineEntityType,
  idParam: string,
) {
  return async (request: NextRequest, ctx: Params) => {
    const auth = await getAuthSession()
    if (!auth.ok) return handleError(auth.error)

    const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
    if (!limit.ok) return handleError(limit.error)

    const params = await ctx.params
    const parsed = TimelineQuerySchema.safeParse(queryObject(request.url))
    if (!parsed.success) {
      return standardError(
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Parâmetros inválidos',
        parsed.error.issues,
      )
    }
    const query = parsed.data

    let entity: TimelineEntity = { type, id: params[idParam] }
    if (type === 'CUSTOMER') {
      // A customer is a company or a person with a won deal (no own table).
      entity = { type: query.kind ?? 'COMPANY', id: params[idParam] }
    }

    const filters = {
      categories: query.categories,
      from: query.from ? startOfDay(query.from) : undefined,
      to: query.to ? endOfDay(query.to) : undefined,
      actor: query.actor,
    }

    if (query.format === 'csv') {
      const csv = await CrmTimelineService.exportCsv(
        auth.value.user.id,
        params.id,
        entity,
        filters,
      )
      if (!csv.ok) return handleError(csv.error)
      return new Response(csv.value, {
        status: 200,
        headers: {
          'content-type': 'text/csv; charset=utf-8',
          'content-disposition': `attachment; filename="linha-do-tempo-${entity.type.toLowerCase()}-${entity.id}.csv"`,
          'cache-control': 'private, no-store',
        },
      })
    }

    const result = await CrmTimelineService.list(
      auth.value.user.id,
      params.id,
      entity,
      { ...filters, cursor: query.cursor, limit: query.limit },
    )
    if (!result.ok) return handleError(result.error)
    return successResponse(result.value)
  }
}
