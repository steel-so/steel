import type { NextRequest } from 'next/server'
import { searchParamsToRecord } from '@/src/lib/crm-reports/filters'
import { consume, crmReportExportLimiter } from '@/src/lib/rate-limit'
import { CrmReportRunQuerySchema } from '@/src/schemas/crm-report-hub.schema'
import { CrmReportRunService } from '@/src/services/crm-report-run.service'
import {
  handleError,
  standardError,
  successResponse,
} from '@/utils/http-response'

/**
 * `GET /crm/reports/[reportId]` for a report of the code registry
 * (`campaigns`, `sales-performance`): `?format=json|csv|xlsx|pdf` plus the
 * filters in the query (`period` or `from`/`to`, comma-separated lists).
 * Downloads have their own, tighter rate limit and are audited by the service.
 */
export async function respondWithRegisteredReport(
  request: NextRequest,
  userId: string,
  workspaceId: string,
  reportKey: string,
): Promise<Response> {
  const query = CrmReportRunQuerySchema.safeParse({
    format: request.nextUrl.searchParams.get('format') ?? undefined,
  })
  if (!query.success) {
    return standardError(
      'VALIDATION_ERROR',
      'Formato inválido: use json, csv, xlsx ou pdf',
      query.error.issues,
    )
  }
  const params = searchParamsToRecord(request.nextUrl.searchParams)
  const { format } = query.data

  if (format === 'json') {
    const result = await CrmReportRunService.run(
      userId,
      workspaceId,
      reportKey,
      params,
    )
    if (!result.ok) return handleError(result.error)
    return successResponse(result.value)
  }

  const limit = await consume(crmReportExportLimiter, `user:${userId}`)
  if (!limit.ok) return handleError(limit.error)

  const file = await CrmReportRunService.export(
    userId,
    workspaceId,
    reportKey,
    params,
    format,
  )
  if (!file.ok) return handleError(file.error)

  return new Response(new Uint8Array(file.value.body), {
    status: 200,
    headers: {
      'Content-Type': file.value.contentType,
      'Content-Disposition': `attachment; filename="${file.value.filename}"`,
      'Cache-Control': 'no-store',
    },
  })
}
