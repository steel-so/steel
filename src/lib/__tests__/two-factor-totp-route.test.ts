import type { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/axiom/server', () => ({
  withAxiom: (fn: unknown) => fn,
}))
vi.mock('@/src/lib/auth-session', () => ({ getAuthSession: vi.fn() }))
vi.mock('@/src/lib/rate-limit', () => ({
  otpLimiter: { name: 'otp' },
  consume: vi.fn(),
}))
vi.mock('@/src/services/two-factor.service', () => ({
  TwoFactorService: {
    status: vi.fn(),
    confirmTotp: vi.fn(),
    disableTotp: vi.fn(),
  },
}))

import { DELETE, GET, POST } from '@/app/api/users/me/two-factor/totp/route'
import { unauthorized } from '@/src/errors'
import { rateLimited } from '@/src/errors/app-error'
import { getAuthSession } from '@/src/lib/auth-session'
import { consume, otpLimiter } from '@/src/lib/rate-limit'
import { err, ok } from '@/src/lib/result'
import { TwoFactorService } from '@/src/services/two-factor.service'

const session = vi.mocked(getAuthSession)
const limit = vi.mocked(consume)
const service = vi.mocked(TwoFactorService)
const status = {
  twoFactorEnabled: true,
  totpEnabled: true,
  hasSecret: true,
}
type Handler = (request: NextRequest) => Promise<Response>

function call(route: unknown, method: string, body?: unknown) {
  return (route as Handler)(
    new Request('http://localhost/api/users/me/two-factor/totp', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }) as NextRequest,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  session.mockResolvedValue(ok({ user: { id: 'u1' } } as never))
  limit.mockResolvedValue(ok(undefined))
  service.status.mockResolvedValue(ok(status))
  service.confirmTotp.mockResolvedValue(ok(status))
  service.disableTotp.mockResolvedValue(ok(status))
})

describe('/api/users/me/two-factor/totp', () => {
  it.each([
    ['GET', GET],
    ['POST', POST],
    ['DELETE', DELETE],
  ])('%s answers 401 without a session', async (method, route) => {
    session.mockResolvedValue(err(unauthorized('Não autenticado')))

    const res = await call(route, method)

    expect(res.status).toBe(401)
    expect(service.status).not.toHaveBeenCalled()
    expect(service.confirmTotp).not.toHaveBeenCalled()
    expect(service.disableTotp).not.toHaveBeenCalled()
  })

  it('confirms only the session user, ignoring a userId in the body', async () => {
    const res = await call(POST, 'POST', { code: '123456', userId: 'u2' })

    expect(res.status).toBe(200)
    expect(limit).toHaveBeenCalledWith(otpLimiter, 'totp-confirm:u1')
    expect(service.confirmTotp).toHaveBeenCalledWith(
      'u1',
      '123456',
      expect.any(Headers),
    )
  })

  it('refuses a malformed code with 422', async () => {
    const res = await call(POST, 'POST', { code: 'abc' })

    expect(res.status).toBe(422)
    expect(service.confirmTotp).not.toHaveBeenCalled()
  })

  it('stops code guessing with 429', async () => {
    limit.mockResolvedValue(err(rateLimited(900)))

    const res = await call(POST, 'POST', { code: '123456' })

    expect(res.status).toBe(429)
    expect(service.confirmTotp).not.toHaveBeenCalled()
  })

  it('requires the password to switch the app off', async () => {
    expect((await call(DELETE, 'DELETE', {})).status).toBe(422)
    expect(service.disableTotp).not.toHaveBeenCalled()

    await call(DELETE, 'DELETE', { password: 'Test@12345678' })

    expect(limit).toHaveBeenLastCalledWith(otpLimiter, 'totp-disable:u1')
    expect(service.disableTotp).toHaveBeenCalledWith(
      'u1',
      'Test@12345678',
      expect.any(Headers),
    )
  })
})
