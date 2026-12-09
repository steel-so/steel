import { ApiError } from '@/src/hooks/_fetch'

const MAX_RETRIES = 2
const MAX_RATE_LIMIT_WAIT_MS = 30_000

/**
 * Retry policy of every query: a 429 is retried after the wait the server
 * asked for, other client errors are final, anything else gets a short
 * exponential backoff.
 */
export function shouldRetryQuery(failureCount: number, error: unknown) {
  if (failureCount >= MAX_RETRIES) return false
  if (error instanceof ApiError) {
    if (error.status === 429) return true
    if (error.status >= 400 && error.status < 500) return false
  }
  return true
}

export function queryRetryDelay(failureCount: number, error: unknown) {
  if (error instanceof ApiError && error.status === 429) {
    const seconds = error.retryAfterSeconds ?? 5
    return Math.min(seconds * 1000, MAX_RATE_LIMIT_WAIT_MS)
  }
  return Math.min(1000 * 2 ** failureCount, 10_000)
}
