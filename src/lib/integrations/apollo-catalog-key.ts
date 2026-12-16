import { APOLLO_CATALOG_API_KEY } from '@/lib/env/server'

/**
 * Platform Apollo key for the catalog keyword count (worker env, optional).
 * `null` when it is not configured: the job then does nothing.
 */
export function getApolloCatalogApiKey(): string | null {
  return APOLLO_CATALOG_API_KEY ? APOLLO_CATALOG_API_KEY : null
}
