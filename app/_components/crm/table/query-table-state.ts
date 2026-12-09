import {
  getQueryStatus,
  type QueryStatusSource,
} from '@/app/_components/whatsapp/query-error-state'
import { ApiError } from '@/src/hooks/_fetch'
import { RATE_LIMITED_MESSAGE } from '@/src/hooks/use-crm-resource-list'

/**
 * `error` and `retrying` props of `DataTable` for a TanStack query: a pt-BR
 * message once it gave up (never the raw 429 text) and the retry flag while
 * a rate-limited call is being tried again.
 */
export function queryTableState(query: QueryStatusSource): {
  error: string | null
  retrying: boolean
} {
  const status = getQueryStatus(query)
  if (status !== 'error')
    return { error: null, retrying: status === 'retrying' }
  const failure = query.error
  if (failure instanceof ApiError && failure.status === 429) {
    return { error: RATE_LIMITED_MESSAGE, retrying: false }
  }
  return {
    error:
      failure instanceof Error && failure.message
        ? failure.message
        : 'Não foi possível carregar a lista.',
    retrying: false,
  }
}
