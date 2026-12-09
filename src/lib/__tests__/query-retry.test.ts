import { describe, expect, it } from 'vitest'
import { ApiError } from '@/src/hooks/_fetch'
import { queryRetryDelay, shouldRetryQuery } from '../query-retry'

const rateLimited = (retryAfterSeconds: number | null) =>
  new ApiError('Muitas tentativas', 'RATE_LIMITED', 429, undefined, {
    retryAfterSeconds,
  })

describe('shouldRetryQuery', () => {
  it('retries a rate limit once and a server error a couple of times', () => {
    expect(shouldRetryQuery(0, rateLimited(3))).toBe(true)
    expect(shouldRetryQuery(1, rateLimited(3))).toBe(false)
    expect(shouldRetryQuery(1, new ApiError('x', null, 500))).toBe(true)
    expect(shouldRetryQuery(0, new TypeError('network'))).toBe(true)
    expect(shouldRetryQuery(2, new ApiError('x', null, 500))).toBe(false)
  })

  it('does not retry other client errors', () => {
    expect(shouldRetryQuery(0, new ApiError('x', 'FORBIDDEN', 403))).toBe(false)
    expect(shouldRetryQuery(0, new ApiError('x', 'NOT_FOUND', 404))).toBe(false)
  })
})

describe('queryRetryDelay', () => {
  it('waits what Retry-After asks, within a 5 s cap', () => {
    expect(queryRetryDelay(0, rateLimited(3))).toBe(3000)
    expect(queryRetryDelay(0, rateLimited(7))).toBe(5000)
    expect(queryRetryDelay(0, rateLimited(120))).toBe(5000)
    expect(queryRetryDelay(0, rateLimited(null))).toBe(5000)
  })

  it('backs off exponentially for other errors', () => {
    expect(queryRetryDelay(0, new ApiError('x', null, 500))).toBe(1000)
    expect(queryRetryDelay(1, new ApiError('x', null, 500))).toBe(2000)
    expect(queryRetryDelay(9, new ApiError('x', null, 500))).toBe(10_000)
  })
})
