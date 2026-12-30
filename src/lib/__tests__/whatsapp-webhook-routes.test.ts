import { createHmac } from 'node:crypto'
import type { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const env = vi.hoisted(() => ({
  appSecret: 'meta-secret' as string | undefined,
  verifyToken: 'verify-token' as string | undefined,
}))

vi.mock('@/lib/axiom/server', () => ({
  withAxiom: (fn: unknown) => fn,
}))
vi.mock('@/lib/env/server', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  get WHATSAPP_META_APP_SECRET() {
    return env.appSecret
  },
  get WHATSAPP_META_VERIFY_TOKEN() {
    return env.verifyToken
  },
}))
vi.mock('@/src/lib/rate-limit', () => ({
  whatsappWebhookLimiter: { name: 'webhook' },
  consume: vi.fn(),
}))
vi.mock('@/src/lib/integrations/status', () => ({
  recordIntegrationSync: vi.fn(),
}))
vi.mock('@/src/repositories/whatsapp-connection.repository', () => ({
  WhatsAppConnectionRepository: {
    findByMetaPhoneNumberId: vi.fn(),
    findByZapiInstanceId: vi.fn(),
  },
}))
vi.mock('@/src/services/authz', () => ({ assertModuleEnabled: vi.fn() }))
vi.mock('@/src/services/whatsapp-connection-health.service', () => ({
  metaConnectionError: vi.fn(),
  WhatsAppConnectionHealthService: { markUp: vi.fn(), markDown: vi.fn() },
}))
vi.mock('@/src/services/whatsapp-webhook.service', () => ({
  WhatsAppWebhookService: {
    ingestInboundMessage: vi.fn(),
    ingestOutboundEdit: vi.fn(),
    ingestOutboundDeviceMessage: vi.fn(),
    ingestInboundGroupMessage: vi.fn(),
    ingestInboundReaction: vi.fn(),
    ingestStatusUpdate: vi.fn(),
    ingestIdentityChange: vi.fn(),
  },
}))
vi.mock('@/src/services/whatsapp-template.service', () => ({
  WhatsAppTemplateService: { applyWebhookUpdate: vi.fn() },
}))
vi.mock('@/src/services/whatsapp-flow-webhook.service', () => ({
  WhatsAppFlowWebhookService: { applyStatusChange: vi.fn() },
}))
vi.mock('@/src/services/whatsapp-coexistence.service', () => ({
  COEXISTENCE_WEBHOOK_FIELDS: ['history'],
  WhatsAppCoexistenceService: { applyWebhook: vi.fn() },
}))
vi.mock('@/src/services/whatsapp-pix.service', () => ({
  WhatsAppPixService: { handleWebhook: vi.fn() },
}))

import {
  GET as metaGet,
  POST as metaPost,
} from '@/app/api/whatsapp/webhook/meta/route'
import { POST as pixPost } from '@/app/api/whatsapp/webhook/pix/[provider]/route'
import { POST as zapiPost } from '@/app/api/whatsapp/webhook/zapi/route'
import { createFakeWhatsAppConnection } from '@/src/__tests__/factories/whatsapp-connection.factory'
import { forbidden, pixWebhookInvalid } from '@/src/errors'
import { rateLimited } from '@/src/errors/app-error'
import { consume, whatsappWebhookLimiter } from '@/src/lib/rate-limit'
import { err, ok } from '@/src/lib/result'
import { WhatsAppConnectionRepository } from '@/src/repositories/whatsapp-connection.repository'
import { assertModuleEnabled } from '@/src/services/authz'
import { WhatsAppPixService } from '@/src/services/whatsapp-pix.service'
import { WhatsAppWebhookService } from '@/src/services/whatsapp-webhook.service'

const limit = vi.mocked(consume)
const moduleEnabled = vi.mocked(assertModuleEnabled)
const connections = vi.mocked(WhatsAppConnectionRepository)
const webhooks = vi.mocked(WhatsAppWebhookService)
const pix = vi.mocked(WhatsAppPixService)

const connection = createFakeWhatsAppConnection({
  webhookSecret: 'zapi-secret',
})

type Handler = (request: NextRequest) => Promise<Response>
type PixHandler = (
  request: NextRequest,
  ctx: { params: Promise<{ provider: string }> },
) => Promise<Response>

const metaBody = JSON.stringify({
  entry: [
    {
      changes: [
        {
          value: {
            metadata: { phone_number_id: 'pn1' },
            messages: [
              {
                id: 'wamid.1',
                from: '5511988887777',
                type: 'text',
                text: { body: 'oi' },
              },
            ],
          },
        },
      ],
    },
  ],
})

const sign = (body: string, secret = 'meta-secret') =>
  `sha256=${createHmac('sha256', secret).update(body, 'utf8').digest('hex')}`

function postMeta(body: string, signature: string | null) {
  return (metaPost as unknown as Handler)(
    new Request('http://localhost/api/whatsapp/webhook/meta', {
      method: 'POST',
      headers: signature ? { 'x-hub-signature-256': signature } : {},
      body,
    }) as NextRequest,
  )
}

function verifyMeta(token: string) {
  const query = `hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=42`
  return (metaGet as unknown as Handler)(
    new Request(
      `http://localhost/api/whatsapp/webhook/meta?${query}`,
    ) as NextRequest,
  )
}

const zapiBody = {
  instanceId: 'instance-1',
  type: 'ReceivedCallback',
  phone: '5511988887777',
  messageId: 'z1',
  text: { message: 'oi' },
}

function postZapi(secret: string | null, body: unknown = zapiBody) {
  const query = secret === null ? '' : `?secret=${secret}`
  return (zapiPost as unknown as Handler)(
    new Request(`http://localhost/api/whatsapp/webhook/zapi${query}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }) as NextRequest,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  env.appSecret = 'meta-secret'
  env.verifyToken = 'verify-token'
  limit.mockResolvedValue(ok(undefined))
  moduleEnabled.mockResolvedValue(ok(true))
  connections.findByMetaPhoneNumberId.mockResolvedValue(ok(connection))
  connections.findByZapiInstanceId.mockResolvedValue(ok(connection))
  webhooks.ingestInboundMessage.mockResolvedValue(ok(undefined))
})

describe('GET /api/whatsapp/webhook/meta', () => {
  it('echoes the challenge for the configured verify token', async () => {
    const res = await verifyMeta('verify-token')

    expect(res.status).toBe(200)
    expect(await res.text()).toBe('42')
  })

  it('refuses a wrong token', async () => {
    expect((await verifyMeta('wrong')).status).toBe(403)
  })

  it('refuses every token when none is configured', async () => {
    env.verifyToken = undefined

    expect((await verifyMeta('undefined')).status).toBe(403)
  })
})

describe('POST /api/whatsapp/webhook/meta', () => {
  it.each([
    ['a missing signature', null],
    ['another secret', sign(metaBody, 'other-secret')],
    ['a signature of another body', sign(`${metaBody} `)],
    ['a signature without the sha256 prefix', sign(metaBody).slice(7)],
    ['a truncated signature', sign(metaBody).slice(0, -2)],
  ])('refuses %s with 401 before any lookup', async (_name, signature) => {
    const res = await postMeta(metaBody, signature)

    expect(res.status).toBe(401)
    expect(connections.findByMetaPhoneNumberId).not.toHaveBeenCalled()
    expect(webhooks.ingestInboundMessage).not.toHaveBeenCalled()
  })

  it('refuses everything when the app secret is not configured', async () => {
    env.appSecret = undefined

    expect((await postMeta(metaBody, sign(metaBody))).status).toBe(401)
  })

  it('ingests a signed message into the connection of the number', async () => {
    const res = await postMeta(metaBody, sign(metaBody))

    expect(res.status).toBe(200)
    expect(connections.findByMetaPhoneNumberId).toHaveBeenCalledWith('pn1')
    expect(limit).toHaveBeenCalledWith(whatsappWebhookLimiter, connection.id)
    expect(webhooks.ingestInboundMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        connection,
        waId: '5511988887777',
        providerMessageId: 'wamid.1',
        type: 'TEXT',
        text: 'oi',
      }),
    )
  })

  it.each([
    [
      'an unknown number',
      404,
      () => connections.findByMetaPhoneNumberId.mockResolvedValue(ok(null)),
    ],
    [
      'a disabled module',
      403,
      () => moduleEnabled.mockResolvedValue(err(forbidden())),
    ],
    [
      'a spent rate limit',
      429,
      () => limit.mockResolvedValue(err(rateLimited(60))),
    ],
  ])('ingests nothing for %s (%i)', async (_name, status, arrange) => {
    arrange()

    const res = await postMeta(metaBody, sign(metaBody))

    expect(res.status).toBe(status)
    expect(webhooks.ingestInboundMessage).not.toHaveBeenCalled()
  })
})

describe('POST /api/whatsapp/webhook/zapi', () => {
  it.each([
    ['missing', null],
    ['wrong', 'zapi-secreu'],
    ['shorter', 'zapi'],
  ])('refuses a %s secret with 401', async (_name, secret) => {
    const res = await postZapi(secret)

    expect(res.status).toBe(401)
    expect(limit).not.toHaveBeenCalled()
    expect(webhooks.ingestInboundMessage).not.toHaveBeenCalled()
  })

  it('updates the message instead of adding one when a sent text is edited', async () => {
    webhooks.ingestOutboundEdit.mockResolvedValue(ok(undefined))

    const res = await postZapi('zapi-secret', {
      ...zapiBody,
      fromMe: true,
      isEdit: true,
    })

    expect(await res.text()).toBe('EDIT_RECEIVED')
    expect(webhooks.ingestOutboundEdit).toHaveBeenCalledWith({
      connection,
      providerMessageId: 'z1',
      text: 'oi',
    })
    expect(webhooks.ingestOutboundDeviceMessage).not.toHaveBeenCalled()
  })

  it('ingests a message carrying the secret of the connection', async () => {
    const res = await postZapi('zapi-secret')

    expect(res.status).toBe(200)
    expect(connections.findByZapiInstanceId).toHaveBeenCalledWith('instance-1')
    expect(limit).toHaveBeenCalledWith(whatsappWebhookLimiter, connection.id)
    expect(webhooks.ingestInboundMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        connection,
        waId: '5511988887777',
        providerMessageId: 'z1',
      }),
    )
  })

  it('refuses a body without instance or type with 400', async () => {
    const res = await postZapi('zapi-secret', { phone: '55' })

    expect(res.status).toBe(400)
    expect(connections.findByZapiInstanceId).not.toHaveBeenCalled()
  })

  it.each([
    [
      'an unknown instance',
      404,
      () => connections.findByZapiInstanceId.mockResolvedValue(ok(null)),
    ],
    [
      'a disabled module',
      403,
      () => moduleEnabled.mockResolvedValue(err(forbidden())),
    ],
    [
      'a spent rate limit',
      429,
      () => limit.mockResolvedValue(err(rateLimited(60))),
    ],
  ])('ingests nothing for %s (%i)', async (_name, status, arrange) => {
    arrange()

    const res = await postZapi('zapi-secret')

    expect(res.status).toBe(status)
    expect(webhooks.ingestInboundMessage).not.toHaveBeenCalled()
  })
})

describe('POST /api/whatsapp/webhook/pix/[provider]', () => {
  function postPix(raw: string) {
    const url = 'http://localhost/api/whatsapp/webhook/pix/mock?k=1'
    const request = Object.assign(
      new Request(url, {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.5' },
        body: raw,
      }),
      { nextUrl: new URL(url) },
    )
    const response = (pixPost as unknown as PixHandler)(
      request as unknown as NextRequest,
      { params: Promise.resolve({ provider: 'mock' }) },
    )
    return { request, response }
  }

  it('hands the untouched body to the provider check and answers its 401', async () => {
    pix.handleWebhook.mockResolvedValue(err(pixWebhookInvalid()))

    const { request, response } = postPix('{ "a" : 1 }')

    expect((await response).status).toBe(401)
    expect(pix.handleWebhook).toHaveBeenCalledWith(
      'mock',
      request.headers,
      '{ "a" : 1 }',
      request.nextUrl.searchParams,
    )
  })

  it('answers 429 per caller IP without processing', async () => {
    limit.mockResolvedValue(err(rateLimited(60)))

    const res = await postPix('{}').response

    expect(res.status).toBe(429)
    expect(limit).toHaveBeenCalledWith(
      whatsappWebhookLimiter,
      'pix:203.0.113.5',
    )
    expect(pix.handleWebhook).not.toHaveBeenCalled()
  })
})
