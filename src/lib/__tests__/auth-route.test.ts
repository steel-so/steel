import { beforeEach, describe, expect, it, vi } from 'vitest'

const { handler, getSession } = vi.hoisted(() => ({
  handler: { GET: vi.fn(), POST: vi.fn() },
  getSession: vi.fn(),
}))

vi.mock('@/lib/axiom/server', () => ({
  withAxiom: (fn: unknown) => fn,
}))
vi.mock('better-auth/next-js', () => ({ toNextJsHandler: () => handler }))
vi.mock('@/src/lib/auth', () => ({ auth: { api: { getSession } } }))
vi.mock('@/src/lib/mcp/token-lifecycle', () => ({
  withGrantLifecycle: (
    request: Request,
    _pathname: string,
    next: (request: Request) => Promise<Response>,
  ) => next(request),
}))
vi.mock('@/src/lib/rate-limit', () => ({
  authLimiter: { name: 'auth' },
  otpLimiter: { name: 'otp' },
  oauthLimiter: { name: 'oauth' },
  oauthRegisterLimiter: { name: 'oauth-register' },
  consume: vi.fn(),
}))

import { GET, POST } from '@/app/api/auth/[...all]/route'
import { rateLimited } from '@/src/errors/app-error'
import {
  authLimiter,
  consume,
  oauthLimiter,
  oauthRegisterLimiter,
  otpLimiter,
} from '@/src/lib/rate-limit'
import { err, ok } from '@/src/lib/result'

const mockedConsume = vi.mocked(consume)
type Handler = (request: Request) => Promise<Response>

function call(
  method: 'GET' | 'POST',
  path: string,
  headers: Record<string, string> = {},
) {
  const route = (method === 'GET' ? GET : POST) as unknown as Handler
  return route(
    new Request(`http://localhost${path}`, {
      method,
      headers: { 'x-forwarded-for': '203.0.113.9', ...headers },
    }),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mockedConsume.mockResolvedValue(ok(undefined))
  handler.GET.mockResolvedValue(new Response('ok'))
  handler.POST.mockResolvedValue(new Response('ok'))
  getSession.mockResolvedValue(null)
})

describe('POST /api/auth/* rate limit', () => {
  it.each([
    '/api/auth/sign-in/email',
    '/api/auth/sign-up/email',
    '/api/auth/two-factor/verify-totp',
    '/api/auth/two-factor/verify-backup-code',
    '/api/auth/request-password-reset',
    '/api/auth/reset-password',
    '/api/auth/email-otp/verify-email',
  ])('limits %s per IP and path', async (path) => {
    await call('POST', path)

    expect(mockedConsume).toHaveBeenCalledWith(
      authLimiter,
      `203.0.113.9:${path}`,
    )
    expect(handler.POST).toHaveBeenCalledOnce()
  })

  it('answers 429 with Retry-After without reaching Better Auth', async () => {
    mockedConsume.mockResolvedValue(err(rateLimited(60)))

    const res = await call('POST', '/api/auth/sign-in/email')

    expect(res.status).toBe(429)
    expect(res.headers.get('Retry-After')).toBe('60')
    expect(handler.POST).not.toHaveBeenCalled()
  })

  it('leaves sign-out and session reads unlimited', async () => {
    await call('POST', '/api/auth/sign-out')
    await call('GET', '/api/auth/get-session')

    expect(mockedConsume).not.toHaveBeenCalled()
  })
})

describe('second factor code budget', () => {
  const path = '/api/auth/two-factor/verify-otp'

  it('keys the code budget by the signed-in user', async () => {
    getSession.mockResolvedValue({ user: { id: 'u1' } })

    await call('POST', path)

    expect(mockedConsume).toHaveBeenCalledWith(otpLimiter, `user:u1:${path}`)
  })

  it('keys a pending sign-in by its two factor cookie', async () => {
    await call('POST', path, {
      cookie: 'a=1; better-auth.two_factor=challenge-1',
    })

    expect(mockedConsume).toHaveBeenCalledWith(
      otpLimiter,
      `2fa-cookie:challenge-1:${path}`,
    )
  })

  it('falls back to the IP without session or challenge', async () => {
    getSession.mockRejectedValue(new Error('partial session'))

    await call('POST', path)

    expect(mockedConsume).toHaveBeenCalledWith(
      otpLimiter,
      `ip:203.0.113.9:${path}`,
    )
  })

  it('refuses the code once the budget is spent', async () => {
    mockedConsume.mockImplementation(async (limiter) =>
      limiter === otpLimiter ? err(rateLimited(900)) : ok(undefined),
    )

    const res = await call('POST', '/api/auth/two-factor/send-otp')

    expect(res.status).toBe(429)
    expect(handler.POST).not.toHaveBeenCalled()
  })
})

describe('OAuth provider budget', () => {
  it('gives client registration its own tighter budget', async () => {
    await call('POST', '/api/auth/oauth2/register')

    expect(mockedConsume).toHaveBeenCalledWith(
      oauthRegisterLimiter,
      '203.0.113.9:/api/auth/oauth2/register',
    )
  })

  it('limits the other OAuth endpoints on GET too', async () => {
    mockedConsume.mockResolvedValue(err(rateLimited(30)))

    const res = await call('GET', '/api/auth/oauth2/authorize')

    expect(res.status).toBe(429)
    expect(mockedConsume).toHaveBeenCalledWith(
      oauthLimiter,
      '203.0.113.9:/api/auth/oauth2/authorize',
    )
    expect(handler.GET).not.toHaveBeenCalled()
  })
})
