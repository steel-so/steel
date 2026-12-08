import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'

vi.mock('@/src/lib/auth-session', () => ({ getAuthSession: vi.fn() }))
vi.mock('@/src/lib/consent', () => ({ requireConsent: vi.fn() }))
vi.mock('@/src/lib/rate-limit', () => ({
  apiLimiter: { name: 'api' },
  consume: vi.fn(),
}))

import { forbidden, rateLimited, unauthorized } from '@/src/errors'
import { getAuthSession } from '@/src/lib/auth-session'
import { requireConsent } from '@/src/lib/consent'
import { consume } from '@/src/lib/rate-limit'
import { err, ok } from '@/src/lib/result'
import {
  authorizedUser,
  parseBody,
  parseQuery,
  publicIp,
} from '@/utils/crm-deals-route'

const session = vi.mocked(getAuthSession)
const limiter = vi.mocked(consume)
const consent = vi.mocked(requireConsent)

describe('authorizedUser', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    session.mockResolvedValue(ok({ user: { id: 'u1' } }) as never)
    limiter.mockResolvedValue(ok(undefined) as never)
    consent.mockResolvedValue(ok(true as const))
  })

  it('propagates a missing session', async () => {
    session.mockResolvedValue(err(unauthorized('x')) as never)
    expectErr(await authorizedUser(), 'UNAUTHORIZED')
  })

  it('propagates the rate limit error', async () => {
    limiter.mockResolvedValue(err(rateLimited(5)) as never)
    expectErr(await authorizedUser(), 'RATE_LIMITED')
    expect(limiter).toHaveBeenCalledWith(expect.anything(), 'user:u1')
  })

  it('skips consent when no label is given', async () => {
    expect(expectOk(await authorizedUser())).toBe('u1')
    expect(consent).not.toHaveBeenCalled()
  })

  it('requires consent when a label is given', async () => {
    consent.mockResolvedValue(err(forbidden('no')))
    expectErr(await authorizedUser('deals'), 'FORBIDDEN')
    consent.mockResolvedValue(ok(true as const))
    expect(expectOk(await authorizedUser('deals'))).toBe('u1')
    expect(consent).toHaveBeenCalledWith('u1', 'deals')
  })
})

describe('parseBody', () => {
  const schema = z.object({ name: z.string().default('x') })
  const post = (body: string) =>
    new Request('http://t/x', { method: 'POST', body })

  it('treats an empty body as {}', async () => {
    expect(expectOk(await parseBody(post(''), schema))).toEqual({ name: 'x' })
  })

  it('parses a valid body', async () => {
    expect(
      expectOk(await parseBody(post('{"name":"a"}'), schema)),
    ).toEqual({ name: 'a' })
  })

  it('fails on malformed json', async () => {
    expectErr(await parseBody(post('{'), schema), 'VALIDATION_ERROR')
  })

  it('fails on schema violations', async () => {
    const error = expectErr(
      await parseBody(post('{"name":1}'), schema),
      'VALIDATION_ERROR',
    )
    expect(error.message).toBe('Dados inválidos')
  })
})

describe('parseQuery', () => {
  const schema = z.object({ q: z.string() })

  it('parses the query string', () => {
    expect(
      expectOk(parseQuery(new Request('http://t/x?q=hi'), schema)),
    ).toEqual({ q: 'hi' })
  })

  it('fails when invalid', () => {
    const error = expectErr(
      parseQuery(new Request('http://t/x'), schema),
      'VALIDATION_ERROR',
    )
    expect(error.message).toBe('Parâmetros inválidos')
  })
})

describe('publicIp', () => {
  beforeEach(() => vi.clearAllMocks())

  it('returns the client ip when allowed', async () => {
    limiter.mockResolvedValue(ok(undefined) as never)
    const request = new Request('http://t/x', {
      headers: { 'x-forwarded-for': '9.9.9.9, 1.1.1.1' },
    })
    expect(expectOk(await publicIp(request, 'b'))).toBe('9.9.9.9')
    expect(limiter).toHaveBeenCalledWith(expect.anything(), 'b:9.9.9.9')
  })

  it('returns the limiter error', async () => {
    limiter.mockResolvedValue(err(rateLimited(5)) as never)
    expectErr(await publicIp(new Request('http://t/x'), 'b'), 'RATE_LIMITED')
  })
})
