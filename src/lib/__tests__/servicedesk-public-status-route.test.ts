import type { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'

vi.mock('@/src/lib/rate-limit', () => ({
  apiLimiter: { name: 'api' },
  consume: vi.fn(),
}))

import { rateLimited } from '@/src/errors'
import { consume } from '@/src/lib/rate-limit'
import { ok } from '@/src/lib/result'
import { guardPublicStatusRoute } from '@/src/lib/servicedesk/public-status-route'

const mockedConsume = vi.mocked(consume)

function req(forwarded?: string): NextRequest {
  const headers = new Headers()
  if (forwarded) headers.set('x-forwarded-for', forwarded)
  return { headers } as unknown as NextRequest
}

describe('guardPublicStatusRoute', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockedConsume.mockResolvedValue(ok(undefined) as never)
  })

  it('rate limits by the first forwarded ip', async () => {
    await guardPublicStatusRoute(req('1.1.1.1, 2.2.2.2'), { slug: 'acme' })
    expect(mockedConsume).toHaveBeenCalledWith(expect.anything(), 'ip:1.1.1.1')
  })

  it('falls back to unknown when no ip header is set', async () => {
    await guardPublicStatusRoute(req(), { slug: 'acme' })
    expect(mockedConsume).toHaveBeenCalledWith(expect.anything(), 'ip:unknown')
  })

  it('returns the limiter error when rate limited', async () => {
    mockedConsume.mockResolvedValue({
      ok: false,
      error: rateLimited(10),
    } as never)
    expectErr(await guardPublicStatusRoute(req('1.1.1.1'), { slug: 'acme' }))
  })

  it('rejects an invalid slug', async () => {
    expectErr(
      await guardPublicStatusRoute(req('1.1.1.1'), { slug: 'A!' }),
      'SD_STATUS_PAGE_NOT_FOUND',
    )
  })

  it('returns the normalized slug with a null token', async () => {
    const value = expectOk(
      await guardPublicStatusRoute(req('1.1.1.1'), { slug: ' Acme ' }),
    )
    expect(value).toEqual({ slug: 'acme', token: null })
  })

  it('rejects a short token', async () => {
    expectErr(
      await guardPublicStatusRoute(req('1.1.1.1'), {
        slug: 'acme',
        token: 'short',
      }),
      'SD_STATUS_SUBSCRIBER_NOT_FOUND',
    )
  })

  it('accepts a valid token', async () => {
    const token = 'a'.repeat(20)
    const value = expectOk(
      await guardPublicStatusRoute(req('1.1.1.1'), { slug: 'acme', token }),
    )
    expect(value).toEqual({ slug: 'acme', token })
  })
})
