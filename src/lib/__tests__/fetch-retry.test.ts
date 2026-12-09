import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchWithRetry,
  RATE_LIMIT_MAX_RETRIES,
  rateLimitDelayMs,
} from '@/src/lib/fetch-retry'

const limited = (retryAfter?: string) =>
  new Response('{}', {
    status: 429,
    headers: retryAfter ? { 'Retry-After': retryAfter } : {},
  })
const ok = () => new Response('{}', { status: 200 })

describe('rateLimitDelayMs', () => {
  it('honours Retry-After in seconds', () => {
    expect(rateLimitDelayMs(0, '2')).toBe(2_000)
  })

  it('caps a huge Retry-After', () => {
    expect(rateLimitDelayMs(0, '3600')).toBe(15_000)
  })

  it('falls back to exponential backoff', () => {
    expect(rateLimitDelayMs(0, null)).toBe(1_000)
    expect(rateLimitDelayMs(1, null)).toBe(2_000)
    expect(rateLimitDelayMs(2, 'abc')).toBe(4_000)
  })
})

describe('fetchWithRetry', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    fetchMock.mockReset()
  })

  it('retries a 429 GET after Retry-After and returns the success', async () => {
    fetchMock.mockResolvedValueOnce(limited('1')).mockResolvedValueOnce(ok())
    const pending = fetchWithRetry('/api/x')
    await vi.advanceTimersByTimeAsync(1_000)
    const res = await pending
    expect(res.status).toBe(200)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('gives up after the maximum number of retries', async () => {
    fetchMock.mockImplementation(async () => limited('1'))
    const pending = fetchWithRetry('/api/x')
    await vi.advanceTimersByTimeAsync(10_000)
    const res = await pending
    expect(res.status).toBe(429)
    expect(fetchMock).toHaveBeenCalledTimes(1 + RATE_LIMIT_MAX_RETRIES)
  })

  it('never repeats a write', async () => {
    fetchMock.mockResolvedValueOnce(limited('1'))
    const res = await fetchWithRetry('/api/x', { method: 'POST' })
    expect(res.status).toBe(429)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('does not retry other errors', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 500 }))
    const res = await fetchWithRetry('/api/x')
    expect(res.status).toBe(500)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
