import { beforeEach, describe, expect, it, vi } from 'vitest'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))
vi.mock('@/src/repositories/sd-requester-whatsapp.repository')
vi.mock('@/src/lib/whatsapp/send', () => ({
  WhatsAppSend: { template: vi.fn(), text: vi.fn() },
}))
vi.mock('@/src/lib/servicedesk/requester-whatsapp', () => ({
  buildSdRequesterComponents: vi.fn(() => ['components']),
  decideSdRequesterSend: vi.fn(),
}))

import { logger } from '@/lib/axiom/logger'
import {
  buildSdRequesterComponents,
  decideSdRequesterSend,
} from '@/src/lib/servicedesk/requester-whatsapp'
import { WhatsAppSend } from '@/src/lib/whatsapp/send'
import { SdRequesterWhatsappRepository as Repo } from '@/src/repositories/sd-requester-whatsapp.repository'
import {
  type SdRequesterDeliveryInput,
  SdRequesterWhatsapp,
} from '../sd-requester-whatsapp.service'

const config = { templateName: 'tpl', language: 'pt_BR' }

function input(
  over: Partial<SdRequesterDeliveryInput> & {
    provider?: string
    textAllowed?: boolean
  } = {},
): SdRequesterDeliveryInput {
  const { provider = 'META', textAllowed = false, ...rest } = over
  return {
    workspaceId: 'w1',
    connection: { id: 'c1', provider } as never,
    templates: { 'ticket.created': config } as never,
    event: 'ticket.created',
    ticket: { id: 't1', code: 'INC-1', title: 'Falha' },
    payload: { title: 'Novo', body: 'corpo' },
    target: { label: 'Ana', number: '5581999', textAllowed },
    ...rest,
  }
}

describe('SdRequesterWhatsapp.deliver', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(Repo.contactState).mockResolvedValue(
      ok({ optedOut: false, lastInboundAt: null }) as never,
    )
    vi.mocked(Repo.isTemplateApproved).mockResolvedValue(ok(true))
    vi.mocked(decideSdRequesterSend).mockReturnValue({
      action: 'template',
    } as never)
    vi.mocked(WhatsAppSend.template).mockResolvedValue(ok({}) as never)
    vi.mocked(WhatsAppSend.text).mockResolvedValue(ok({}) as never)
  })

  it('skips without any I/O when nothing is configured nor allowed', async () => {
    expect(
      await SdRequesterWhatsapp.deliver(input({ templates: {} as never })),
    ).toBe('skipped')
    expect(Repo.contactState).not.toHaveBeenCalled()
  })

  it('skips and logs when the contact state cannot be read', async () => {
    vi.mocked(Repo.contactState).mockResolvedValue(err(databaseError('x')))
    expect(await SdRequesterWhatsapp.deliver(input())).toBe('skipped')
    expect(logger.warn).toHaveBeenCalledWith(
      'servicedesk.notify.requester_whatsapp_state_failed',
      expect.objectContaining({ reason: 'DATABASE_ERROR' }),
    )
  })

  it('checks template approval on Meta only', async () => {
    await SdRequesterWhatsapp.deliver(input())
    expect(Repo.isTemplateApproved).toHaveBeenCalledWith(
      'w1',
      'c1',
      'tpl',
      'pt_BR',
    )
    expect(decideSdRequesterSend).toHaveBeenCalledWith(
      expect.objectContaining({
        templateApproved: true,
        templateConfigured: true,
      }),
    )

    vi.clearAllMocks()
    vi.mocked(Repo.contactState).mockResolvedValue(
      ok({ optedOut: false, lastInboundAt: null }) as never,
    )
    vi.mocked(decideSdRequesterSend).mockReturnValue({
      action: 'text',
    } as never)
    vi.mocked(WhatsAppSend.text).mockResolvedValue(ok({}) as never)
    await SdRequesterWhatsapp.deliver(input({ provider: 'ZAPI' }))
    expect(Repo.isTemplateApproved).not.toHaveBeenCalled()
  })

  it('treats a failed approval lookup as not approved', async () => {
    vi.mocked(Repo.isTemplateApproved).mockResolvedValue(
      err(databaseError('x')),
    )
    await SdRequesterWhatsapp.deliver(input())
    expect(decideSdRequesterSend).toHaveBeenCalledWith(
      expect.objectContaining({ templateApproved: false }),
    )
  })

  it('does not look up approval when no template is configured', async () => {
    vi.mocked(decideSdRequesterSend).mockReturnValue({
      action: 'text',
    } as never)
    await SdRequesterWhatsapp.deliver(
      input({ templates: {} as never, textAllowed: true }),
    )
    expect(Repo.isTemplateApproved).not.toHaveBeenCalled()
  })

  it('logs the skip reason from the decision', async () => {
    vi.mocked(decideSdRequesterSend).mockReturnValue({
      action: 'skip',
      reason: 'opted_out',
    } as never)
    expect(await SdRequesterWhatsapp.deliver(input())).toBe('skipped')
    expect(logger.info).toHaveBeenCalledWith(
      'servicedesk.notify.requester_whatsapp_skipped',
      expect.objectContaining({ reason: 'opted_out' }),
    )
  })

  it('sends the template with its components', async () => {
    expect(await SdRequesterWhatsapp.deliver(input())).toBe('sent')
    expect(buildSdRequesterComponents).toHaveBeenCalledWith(config, {
      code: 'INC-1',
      title: 'Falha',
      headline: 'Novo',
      message: 'corpo',
      requester: 'Ana',
    })
    expect(WhatsAppSend.template).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        to: '5581999',
        templateName: 'tpl',
        language: 'pt_BR',
        components: ['components'],
      }),
    )
  })

  it('sends free text when the decision is text', async () => {
    vi.mocked(decideSdRequesterSend).mockReturnValue({
      action: 'text',
    } as never)
    expect(
      await SdRequesterWhatsapp.deliver(input({ textAllowed: true })),
    ).toBe('sent')
    expect(WhatsAppSend.text).toHaveBeenCalledWith(expect.anything(), {
      to: '5581999',
      text: '*INC-1* — Novo\ncorpo',
    })
  })

  it('falls back to text when the decision is template but no config exists', async () => {
    await SdRequesterWhatsapp.deliver(
      input({ templates: {} as never, textAllowed: true }),
    )
    expect(WhatsAppSend.text).toHaveBeenCalled()
    expect(WhatsAppSend.template).not.toHaveBeenCalled()
  })

  it('reports and logs a failed send', async () => {
    vi.mocked(WhatsAppSend.template).mockResolvedValue(
      err({ code: 'WHATSAPP_SEND_FAILED', message: 'x' }) as never,
    )
    expect(await SdRequesterWhatsapp.deliver(input())).toBe('failed')
    expect(logger.warn).toHaveBeenCalledWith(
      'servicedesk.notify.whatsapp_failed',
      expect.objectContaining({
        requester: true,
        reason: 'WHATSAPP_SEND_FAILED',
      }),
    )
  })
})
