import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/logger')
vi.mock('@/src/repositories/whatsapp-contact.repository')
vi.mock('@/src/repositories/whatsapp-conversation.repository')
vi.mock('@/src/repositories/crm-lead-funnel.repository')
vi.mock('@/src/repositories/crm-lead.repository')
vi.mock('@/src/repositories/whatsapp-scheduling.repository')
vi.mock('@/src/repositories/crm-lead-signal.repository')
vi.mock('../authz')
vi.mock('../crm-lead-signal.service')
vi.mock('../crm-lead-funnel-trigger')
vi.mock('../crm-notification-helpers')

import { emitWorkflowTrigger } from '@/src/lib/crm-workflow/emit'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadFunnelRepository } from '@/src/repositories/crm-lead-funnel.repository'
import { CrmLeadSignalRepository } from '@/src/repositories/crm-lead-signal.repository'
import { WhatsAppContactRepository } from '@/src/repositories/whatsapp-contact.repository'
import { WhatsAppConversationRepository } from '@/src/repositories/whatsapp-conversation.repository'
import { WhatsAppSchedulingSettingsRepository } from '@/src/repositories/whatsapp-scheduling.repository'
import { assertModuleEnabled } from '../authz'
import { CrmLeadFunnelTrigger } from '../crm-lead-funnel-trigger'
import { CrmLeadSignalService } from '../crm-lead-signal.service'
import { notifyCrmCommercialInterest } from '../crm-notification-helpers'
import { WhatsAppLeadIntentService as Service } from '../whatsapp-lead-intent.service'

const conversations = vi.mocked(WhatsAppConversationRepository)
const contacts = vi.mocked(WhatsAppContactRepository)
const funnelRepo = vi.mocked(CrmLeadFunnelRepository)
const leads = vi.mocked(CrmLeadRepository)
const trigger = vi.mocked(CrmLeadFunnelTrigger)
const signals = vi.mocked(CrmLeadSignalService)
const notify = vi.mocked(notifyCrmCommercialInterest)
const scheduling = vi.mocked(WhatsAppSchedulingSettingsRepository)
const signalRepo = vi.mocked(CrmLeadSignalRepository)
const moduleGate = vi.mocked(assertModuleEnabled)

const message = {
  id: 'm1',
  workspaceId: 'ws1',
  conversationId: 'c1',
  text: 'Quanto custa o plano?',
  createdAt: new Date('2026-12-08T12:00:00Z'),
}

async function flush() {
  await new Promise((resolve) => setImmediate(resolve))
}

beforeEach(() => {
  vi.clearAllMocks()
  conversations.findByIdRaw.mockResolvedValue(ok({ contactId: 'ct1' } as never))
  contacts.findById.mockResolvedValue(
    ok({ crmPersonId: 'p1', waId: '5511999990000' } as never),
  )
  signals.record.mockResolvedValue(ok(1))
  scheduling.findByWorkspace.mockResolvedValue(ok(null))
  funnelRepo.findLeadId.mockResolvedValue(ok('l1'))
  leads.findById.mockResolvedValue(
    ok({ id: 'l1', name: 'Jane', ownerId: 'u1' } as never),
  )
  notify.mockResolvedValue(1)
  signalRepo.findRefusalLostLeads.mockResolvedValue(ok([]))
  moduleGate.mockResolvedValue(ok(undefined) as never)
})

describe('WhatsAppLeadIntentService commercial interest hook', () => {
  it('fires COMMERCIAL_INTEREST once per message, after recording every signal', async () => {
    await Service.apply(message, ['price_requested', 'info_requested'])
    await flush()

    expect(trigger.fire).toHaveBeenCalledTimes(1)
    expect(trigger.fire).toHaveBeenCalledWith(
      { workspaceId: 'ws1', personId: 'p1', phone: '5511999990000' },
      'COMMERCIAL_INTEREST',
      'whatsapp_intent',
      'm1',
    )
    expect(signals.record).toHaveBeenCalledTimes(3)
  })

  it('notifies the lead owner with the message snippet', async () => {
    await Service.apply(message, ['price_requested'])
    await flush()

    expect(notify).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      leadId: 'l1',
      leadName: 'Jane',
      ownerId: 'u1',
      snippet: 'Quanto custa o plano?',
      channel: 'WHATSAPP',
      messageId: 'm1',
    })
  })

  it('skips the interest hook when the only signal is a commercial refusal', async () => {
    await Service.apply(message, ['commercial_refusal'])
    await flush()

    expect(trigger.fire).not.toHaveBeenCalledWith(
      expect.anything(),
      'COMMERCIAL_INTEREST',
      expect.anything(),
      expect.anything(),
    )
    expect(notify).not.toHaveBeenCalled()
  })

  it('skips the hook when the message has no commercial signal', async () => {
    await Service.apply({ ...message, text: 'bom dia' }, null)
    await flush()

    expect(trigger.fire).not.toHaveBeenCalled()
  })

  it('does not notify when no lead matches the contact', async () => {
    funnelRepo.findLeadId.mockResolvedValue(ok(null))

    await Service.apply(message, ['demo_requested'])
    await flush()

    expect(trigger.fire).toHaveBeenCalledTimes(1)
    expect(notify).not.toHaveBeenCalled()
  })
})

describe('WhatsAppLeadIntentService automation trigger', () => {
  it('emits commercial-interest-detected with the signals, once per message', async () => {
    await Service.apply(message, ['price_requested', 'info_requested'])
    await flush()

    expect(emitWorkflowTrigger).toHaveBeenCalledTimes(1)
    expect(emitWorkflowTrigger).toHaveBeenCalledWith(
      'commercial-interest-detected',
      expect.objectContaining({
        workspaceId: 'ws1',
        refId: 'whatsapp:m1',
        personId: 'p1',
        phone: '5511999990000',
        channel: 'WHATSAPP',
        data: expect.objectContaining({
          signals: ['price_requested', 'info_requested'],
          conversationId: 'c1',
          viaAi: true,
        }),
      }),
    )
  })

  it('reads the keywords when the AI gave no signals', async () => {
    await Service.apply(message, null)
    await flush()

    expect(emitWorkflowTrigger).toHaveBeenCalledWith(
      'commercial-interest-detected',
      expect.objectContaining({
        data: expect.objectContaining({
          signals: ['price_requested'],
          viaAi: false,
        }),
      }),
    )
  })

  it('does not emit for a refusal or a message with no signal', async () => {
    await Service.apply(message, ['commercial_refusal'])
    await Service.apply({ ...message, text: 'bom dia' }, null)
    await flush()
    expect(emitWorkflowTrigger).not.toHaveBeenCalled()
  })
})

describe('WhatsAppLeadIntentService commercial refusal', () => {
  it('should ask the funnel to close the lead as lost, without the interest hook', async () => {
    await Service.apply({ ...message, text: 'Não tenho interesse' }, [
      'commercial_refusal',
    ])
    await flush()

    expect(trigger.fire).toHaveBeenCalledTimes(1)
    expect(trigger.fire).toHaveBeenCalledWith(
      { workspaceId: 'ws1', personId: 'p1', phone: '5511999990000' },
      'SALE_LOST',
      'commercial_refusal',
      'm1',
      { lossReason: 'NO_INTEREST' },
    )
  })

  it('should not close the lead when the AI reads a postponement as a refusal', async () => {
    await Service.apply(
      { ...message, text: 'Não preciso agora, me chama depois' },
      ['commercial_refusal'],
    )
    await flush()
    expect(trigger.fire).not.toHaveBeenCalled()
  })

  it('should not close the lead when the AI reads a mixed ask as a refusal', async () => {
    await Service.apply(
      { ...message, text: 'Não preciso de suporte, quero vendas' },
      ['commercial_refusal'],
    )
    await flush()
    expect(trigger.fire).not.toHaveBeenCalled()
  })

  it('should not close the lead when the AI repeats an old refusal on a new greeting', async () => {
    await Service.apply({ ...message, text: 'Oi, boa tarde' }, [
      'commercial_refusal',
    ])
    await flush()
    expect(trigger.fire).not.toHaveBeenCalled()
    expect(signals.record).not.toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'commercial_refusal' }),
    )
  })

  it('should close the lead on an explicit stop request from the AI', async () => {
    await Service.apply({ ...message, text: 'Por favor, pare de enviar' }, [
      'commercial_refusal',
    ])
    await flush()
    expect(trigger.fire).toHaveBeenCalledWith(
      expect.anything(),
      'SALE_LOST',
      'commercial_refusal',
      'm1',
      { lossReason: 'NO_INTEREST' },
    )
  })

  it('should not close the lead on interest signals', async () => {
    await Service.apply(message, ['price_requested'])
    await flush()
    expect(trigger.fire).not.toHaveBeenCalledWith(
      expect.anything(),
      'SALE_LOST',
      expect.anything(),
      expect.anything(),
      expect.anything(),
    )
  })
})

describe('WhatsAppLeadIntentService reply key', () => {
  const replyKey = () =>
    signals.record.mock.calls.find(([e]) => e.kind === 'lead_replied')?.[0]
      .eventKey

  it('should count 23:59 and 00:10 BRT of the same local day once', async () => {
    await Service.apply(
      { ...message, createdAt: new Date('2026-12-15T02:59:00Z') },
      [],
    )
    const late = replyKey()
    signals.record.mockClear()
    await Service.apply(
      { ...message, createdAt: new Date('2026-12-15T00:10:00Z') },
      [],
    )
    expect(replyKey()).toBe(late)
    expect(late).toBe('whatsapp:replied:c1:2026-12-14')
  })

  it('should start a new key after local midnight', async () => {
    await Service.apply(
      { ...message, createdAt: new Date('2026-12-15T03:00:00Z') },
      [],
    )
    expect(replyKey()).toBe('whatsapp:replied:c1:2026-12-15')
  })

  it('should use the zone of the workspace scheduling settings', async () => {
    scheduling.findByWorkspace.mockResolvedValue(
      ok({ timezone: 'Europe/Warsaw' } as never),
    )
    await Service.apply(
      { ...message, createdAt: new Date('2026-12-15T00:10:00Z') },
      [],
    )
    expect(replyKey()).toBe('whatsapp:replied:c1:2026-12-15')
  })
})

describe('WhatsAppLeadIntentService lost lead warning', () => {
  const lost = { id: 'l9', name: 'Acme', ownerId: 'u1' }

  beforeEach(() => {
    signalRepo.findRefusalLostLeads.mockResolvedValue(ok([lost]))
  })

  it('warns the owner once per lead and local day when a refusal-lost lead asks for price', async () => {
    await Service.apply(message, ['price_requested'])
    await flush()

    expect(signalRepo.findRefusalLostLeads).toHaveBeenCalledWith(
      'ws1',
      { personId: 'p1', phone: '5511999990000' },
      'commercial_refusal',
    )
    expect(notify).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      leadId: 'l9',
      leadName: 'Acme',
      ownerId: 'u1',
      snippet: '',
      channel: 'WHATSAPP',
      messageId: 'm1',
      lostLeadDay: '2026-12-08',
    })
  })

  it('keeps the same day key for a second message of the day, so the notice dedupes', async () => {
    await Service.apply(message, ['demo_requested'])
    await Service.apply(
      { ...message, id: 'm2', createdAt: new Date('2026-12-08T20:00:00Z') },
      ['price_requested'],
    )
    await flush()

    const days = notify.mock.calls
      .map(([input]) => input.lostLeadDay)
      .filter(Boolean)
    expect(days).toEqual(['2026-12-08', '2026-12-08'])
  })

  it('does not warn on a greeting or a new refusal', async () => {
    await Service.apply({ ...message, text: 'Oi, boa tarde' }, null)
    await Service.apply({ ...message, text: 'Não tenho interesse' }, null)
    await flush()

    expect(signalRepo.findRefusalLostLeads).not.toHaveBeenCalled()
  })

  it('does not warn for an info request alone', async () => {
    await Service.apply(message, ['info_requested'])
    await flush()

    expect(signalRepo.findRefusalLostLeads).not.toHaveBeenCalled()
  })

  it('does not warn when the CRM module is off', async () => {
    moduleGate.mockResolvedValue({ ok: false, error: { code: 'X' } } as never)

    await Service.apply(message, ['price_requested'])
    await flush()

    expect(signalRepo.findRefusalLostLeads).not.toHaveBeenCalled()
  })

  it('does not warn when no refusal-lost lead matches (open or manual loss)', async () => {
    signalRepo.findRefusalLostLeads.mockResolvedValue(ok([]))

    await Service.apply(message, ['price_requested'])
    await flush()

    expect(
      notify.mock.calls.filter(([input]) => input.lostLeadDay),
    ).toHaveLength(0)
  })
})
