import { ApiError } from '@/src/hooks/_fetch'

const MAX_RETRIES = 2
const MAX_RATE_LIMIT_RETRIES = 1
const MAX_RATE_LIMIT_WAIT_MS = 5000

/**
 * Retry policy of every query: a 429 is retried once after a short wait
 * (the server window is longer, so the screen shows the retry state instead
 * of waiting silently), other client errors are final, anything else gets a
 * short exponential backoff.
 */
export function shouldRetryQuery(failureCount: number, error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 429) return failureCount < MAX_RATE_LIMIT_RETRIES
    if (error.status >= 400 && error.status < 500) return false
  }
  return failureCount < MAX_RETRIES
}

export function queryRetryDelay(failureCount: number, error: unknown) {
  if (error instanceof ApiError && error.status === 429) {
    const seconds = error.retryAfterSeconds ?? 5
    return Math.min(seconds * 1000, MAX_RATE_LIMIT_WAIT_MS)
  }
  return Math.min(1000 * 2 ** failureCount, 10_000)
}
