import { withAxiom } from '@/lib/axiom/server'
import { getAuthSession } from '@/src/lib/auth-session'
import { requireConsent } from '@/src/lib/consent'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { AdminApolloCatalogService } from '@/src/services/admin-apollo-catalog.service'
import { handleError, successResponse } from '@/utils/http-response'

/** Carrega os segmentos iniciais do catálogo (idempotente, só admin). */
export const POST = withAxiom(async () => {
  const auth = await getAuthSession()
  if (!auth.ok) return handleError(auth.error)

  const limit = await consume(apiLimiter, `user:${auth.value.user.id}`)
  if (!limit.ok) return handleError(limit.error)

  const consent = await requireConsent(
    auth.value.user.id,
    'POST /api/admin/apollo-segments/seed',
  )
  if (!consent.ok) return handleError(consent.error)

  const result = await AdminApolloCatalogService.seed(auth.value.user.id)
  if (!result.ok) return handleError(result.error)
  return successResponse(result.value)
})
