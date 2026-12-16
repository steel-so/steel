import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { AdminApolloCatalogService } from '@/src/services/admin-apollo-catalog.service'
import { handleError, successResponse } from '@/utils/http-response'

/** Segmentos do catálogo global da Apollo (só admin da plataforma). */
export const GET = withAxiom(async () => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const result = await AdminApolloCatalogService.listSegments(
    auth.value.user.id,
  )
  if (!result.ok) return handleError(result.error)
  return successResponse(result.value)
})
