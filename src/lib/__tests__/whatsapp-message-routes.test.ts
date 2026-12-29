import type { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/axiom/server', () => ({
  withAxiom: (fn: unknown) => fn,
}))
vi.mock('@/src/lib/auth-session', () => ({ getAuthSession: vi.fn() }))
vi.mock('@/src/lib/rate-limit', () => ({
  apiLimiter: { name: 'api' },
  consume: vi.fn(),
}))
vi.mock('@/src/services/whatsapp-message.service', () => ({
  WhatsAppMessageService: { list: vi.fn(), sendText: vi.fn() },
}))

import { POST } from '@/app/api/workspaces/[id]/whatsapp/conversations/[conversationId]/messages/route'
import { forbidden, unauthorized } from '@/src/errors'
import { rateLimited } from '@/src/errors/app-error'
import { getAuthSession } from '@/src/lib/auth-session'
import { apiLimiter, consume } from '@/src/lib/rate-limit'
import { err, ok } from '@/src/lib/result'
import { WhatsAppMessageService } from '@/src/services/whatsapp-message.service'

const session = vi.mocked(getAuthSession)
const limit = vi.mocked(consume)
const send = vi.mocked(WhatsAppMessageService.sendText)

type Handler = (
  request: NextRequest,
  ctx: { params: Promise<{ id: string; conversationId: string }> },
) => Promise<Response>

function post(body: unknown) {
  return (POST as unknown as Handler)(
    new Request('http://localhost/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }) as NextRequest,
    { params: Promise.resolve({ id: 'ws1', conversationId: 'c1' }) },
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  session.mockResolvedValue(ok({ user: { id: 'u1' } } as never))
  limit.mockResolvedValue(ok(undefined))
  send.mockResolvedValue(ok({ id: 'm1' } as never))
})

describe('POST conversation messages', () => {
  it('sends as the session user and answers 201', async () => {
    const res = await post({ text: 'oi' })

    expect(res.status).toBe(201)
    expect(limit).toHaveBeenCalledWith(apiLimiter, 'user:u1')
    expect(send).toHaveBeenCalledWith(
      'u1',
      'ws1',
      'c1',
      expect.objectContaining({ text: 'oi' }),
    )
  })

  it.each([
    [
      'no session',
      401,
      () => session.mockResolvedValue(err(unauthorized('Não autenticado'))),
    ],
    [
      'a spent rate limit',
      429,
      () => limit.mockResolvedValue(err(rateLimited(60))),
    ],
  ])('sends nothing with %s (%i)', async (_name, status, arrange) => {
    arrange()

    const res = await post({ text: 'oi' })

    expect(res.status).toBe(status)
    expect(send).not.toHaveBeenCalled()
  })

  it('refuses an empty body with 422', async () => {
    const res = await post({})

    expect(res.status).toBe(422)
    expect(send).not.toHaveBeenCalled()
  })

  it('answers 403 when the service denies the workspace', async () => {
    send.mockResolvedValue(err(forbidden()))

    expect((await post({ text: 'oi' })).status).toBe(403)
  })
})
