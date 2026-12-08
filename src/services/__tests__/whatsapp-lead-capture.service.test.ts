import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ok } from '@/src/lib/result'
import { CrmLeadService } from '@/src/services/crm-lead.service'
import { WhatsAppLeadCaptureService } from '@/src/services/whatsapp-lead-capture.service'

vi.mock('@/src/services/crm-lead.service', () => ({
  CrmLeadService: { intake: vi.fn() },
}))
vi.mock('@/lib/axiom/logger', () => ({
  logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() },
}))

const intake = vi.mocked(CrmLeadService.intake)

const connection = {
  id: 'c1',
  workspaceId: 'ws1',
  createdById: 'u1',
  captureLeads: true,
}
const contact = { id: 'ct1', name: 'Ana', waId: '5581999990000' }

describe('WhatsAppLeadCaptureService.capture', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    intake.mockResolvedValue(ok({ lead: { id: 'l1' } as never, created: true }))
  })

  it('opens a WhatsApp-origin lead for a contact on an enabled line', async () => {
    await WhatsAppLeadCaptureService.capture(connection, contact)

    expect(intake).toHaveBeenCalledWith(
      'ws1',
      {
        kind: 'system',
        createdById: 'u1',
        via: 'whatsapp_capture',
        refId: 'c1',
      },
      {
        name: 'Ana',
        phones: ['5581999990000'],
        source: 'WhatsApp',
        channel: 'WhatsApp',
      },
    )
  })

  it('does nothing when the line has capture off', async () => {
    await WhatsAppLeadCaptureService.capture(
      { ...connection, captureLeads: false },
      contact,
    )
    expect(intake).not.toHaveBeenCalled()
  })

  it('skips contacts without a phone number', async () => {
    await WhatsAppLeadCaptureService.capture(connection, {
      ...contact,
      waId: 'BSUID.abc',
    })
    expect(intake).not.toHaveBeenCalled()
  })
})
