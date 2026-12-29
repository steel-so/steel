import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeWhatsAppConnection } from '@/src/__tests__/factories/whatsapp-connection.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'

const { client } = vi.hoisted(() => ({ client: { sendText: vi.fn() } }))

vi.mock('@/src/lib/rate-limit', () => ({
  whatsappSendLimiter: { name: 'send' },
  consume: vi.fn(),
}))
vi.mock('@/src/lib/crypto', () => ({ decryptConnectionSecret: vi.fn() }))
vi.mock('../whatsapp/zapi-client', () => ({ createZapiClient: vi.fn() }))
vi.mock('../whatsapp/meta-client', () => ({ createMetaClient: vi.fn() }))
vi.mock('@/src/services/whatsapp-usage.service', () => ({
  WhatsAppUsageService: { assertCanSend: vi.fn(), record: vi.fn() },
}))
vi.mock('@/src/services/whatsapp-cost.service', () => ({
  WhatsAppCostService: { record: vi.fn() },
}))

import { rateLimited } from '@/src/errors/app-error'
import { decryptConnectionSecret } from '@/src/lib/crypto'
import { consume, whatsappSendLimiter } from '@/src/lib/rate-limit'
import { err } from '@/src/lib/result'
import { WhatsAppUsageService } from '@/src/services/whatsapp-usage.service'
import { createMetaClient } from '../whatsapp/meta-client'
import { WhatsAppSend } from '../whatsapp/send'
import { createZapiClient } from '../whatsapp/zapi-client'

const limit = vi.mocked(consume)
const zapi = vi.mocked(createZapiClient)
const meta = vi.mocked(createMetaClient)
const usage = vi.mocked(WhatsAppUsageService)
const connection = createFakeWhatsAppConnection()
const input = { to: '5511988887777', text: 'oi' }

beforeEach(() => {
  vi.clearAllMocks()
  limit.mockResolvedValue(ok(undefined))
  usage.assertCanSend.mockResolvedValue(ok(undefined))
  vi.mocked(decryptConnectionSecret).mockImplementation(
    async (value) => `plain:${value}`,
  )
  client.sendText.mockResolvedValue({ providerMessageId: 'p1' })
  zapi.mockReturnValue(client as never)
  meta.mockReturnValue(client as never)
})

describe('WhatsAppSend guards', () => {
  it('refuses a send over the per-number rate limit before the provider', async () => {
    limit.mockResolvedValue(err(rateLimited(60)))

    expectErr(await WhatsAppSend.text(connection, input), 'RATE_LIMITED')

    expect(limit).toHaveBeenCalledWith(whatsappSendLimiter, connection.id)
    expect(client.sendText).not.toHaveBeenCalled()
    expect(usage.record).not.toHaveBeenCalled()
  })

  it('hands the Z-API client the decrypted token', async () => {
    expectOk(await WhatsAppSend.text(connection, input))

    expect(zapi).toHaveBeenCalledWith({
      instanceId: 'instance-1',
      token: 'plain:enc:token',
      clientToken: undefined,
    })
    expect(client.sendText).toHaveBeenCalledWith(input)
  })

  it('hands the Meta client the decrypted access token', async () => {
    const official = createFakeWhatsAppConnection({
      provider: 'META',
      metaPhoneNumberId: 'pn1',
      metaWabaId: 'waba1',
      encryptedMetaAccessToken: 'enc:meta',
    })

    expectOk(await WhatsAppSend.text(official, input))

    expect(meta).toHaveBeenCalledWith({
      phoneNumberId: 'pn1',
      wabaId: 'waba1',
      accessToken: 'plain:enc:meta',
    })
  })

  it.each([
    ['Z-API', { encryptedZapiToken: null }],
    ['Meta', { provider: 'META' as const }],
  ])('fails a %s number without credentials', async (_name, overrides) => {
    expectErr(
      await WhatsAppSend.text(createFakeWhatsAppConnection(overrides), input),
      'WHATSAPP_PROVIDER_ERROR',
    )

    expect(client.sendText).not.toHaveBeenCalled()
  })
})
