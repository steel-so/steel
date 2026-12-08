import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeWhatsAppConnection } from '@/src/__tests__/factories/whatsapp-connection.factory'
import { createFakeWhatsAppContact } from '@/src/__tests__/factories/whatsapp-contact.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { forbidden, moduleDisabled } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/src/services/authz', () => ({ assertModuleMember: vi.fn() }))
vi.mock('@/src/repositories/whatsapp-connection.repository')
vi.mock('@/src/repositories/whatsapp-contact.repository')
vi.mock('@/src/services/crm-communication-block.service', () => ({
  CrmCommunicationBlockService: { assertNotBlocked: vi.fn() },
}))
vi.mock('@/src/services/whatsapp-contact-block.service', () => ({
  WhatsAppContactBlockService: { assertCanSend: vi.fn() },
}))
vi.mock('@/src/lib/crm-timeline', () => ({
  CrmTimelineService: { record: vi.fn() },
}))
vi.mock('@/src/services/whatsapp-conversation.service', () => ({
  WhatsAppConversationService: { start: vi.fn() },
}))

import { WhatsAppConnectionRepository } from '@/src/repositories/whatsapp-connection.repository'
import { WhatsAppContactRepository } from '@/src/repositories/whatsapp-contact.repository'
import { assertModuleMember } from '@/src/services/authz'
import { CrmCommunicationBlockService } from '@/src/services/crm-communication-block.service'
import { WhatsAppContactBlockService } from '@/src/services/whatsapp-contact-block.service'
import { WhatsAppConversationService } from '@/src/services/whatsapp-conversation.service'
import {
  ContactConversationService,
  pickLeadConnection,
} from '../contact-conversation.service'

const connRepo = vi.mocked(WhatsAppConnectionRepository)
const contactRepo = vi.mocked(WhatsAppContactRepository)
const gate = vi.mocked(CrmCommunicationBlockService.assertNotBlocked)
const lineGate = vi.mocked(WhatsAppContactBlockService.assertCanSend)
const start = vi.mocked(WhatsAppConversationService.start)

const zapi = createFakeWhatsAppConnection({
  id: 'zapi',
  provider: 'ZAPI',
  status: 'CONNECTED',
})
const meta = createFakeWhatsAppConnection({
  id: 'meta',
  provider: 'META',
  status: 'CONNECTED',
})
const contact = createFakeWhatsAppContact({ id: 'c1', waId: '5511988887777' })

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(assertModuleMember).mockResolvedValue(ok({} as never))
  connRepo.listByWorkspace.mockResolvedValue(ok([meta, zapi]))
  gate.mockResolvedValue(ok(undefined))
  lineGate.mockResolvedValue(ok(undefined))
  start.mockResolvedValue(ok({ id: 'conv1' } as never))
  contactRepo.findManyByWaIds.mockResolvedValue(ok([contact]))
})

describe('pickLeadConnection', () => {
  it('prefers a connected Z-API line, then any connected one', () => {
    expect(pickLeadConnection([meta, zapi])?.id).toBe('zapi')
    expect(pickLeadConnection([meta])?.id).toBe('meta')
    expect(pickLeadConnection([])).toBeNull()
  })
})

describe('ContactConversationService.open', () => {
  it('opens the conversation on the best connected line', async () => {
    const result = expectOk(
      await ContactConversationService.open('u1', 'ws1', { contact }),
    )
    expect(result).toEqual({
      conversationId: 'conv1',
      contactId: 'c1',
      connectionId: 'zapi',
      phone: '5511988887777',
      optedOut: false,
    })
    expect(start).toHaveBeenCalledWith('u1', 'ws1', {
      contactId: 'c1',
      connectionId: 'zapi',
    })
  })

  it('honors the connection the user picked in the chooser', async () => {
    expectOk(
      await ContactConversationService.open('u1', 'ws1', {
        contact,
        connectionId: 'meta',
      }),
    )
    expect(lineGate).toHaveBeenCalledWith(meta, contact.waId)
    expect(gate).toHaveBeenCalledWith('ws1', {
      phone: contact.waId,
      channel: 'WHATSAPP',
    })
    expect(start).toHaveBeenCalledWith('u1', 'ws1', {
      contactId: 'c1',
      connectionId: 'meta',
    })
  })

  it('rejects a connection of another workspace', async () => {
    expectErr(
      await ContactConversationService.open('u1', 'ws1', {
        contact,
        connectionId: 'foreign',
      }),
      'WHATSAPP_CONNECTION_NOT_FOUND',
    )
    expect(start).not.toHaveBeenCalled()
  })

  it('needs a connection at all', async () => {
    connRepo.listByWorkspace.mockResolvedValue(ok([]))
    expectErr(
      await ContactConversationService.open('u1', 'ws1', { contact }),
      'WHATSAPP_CONNECTION_NOT_FOUND',
    )
  })

  it('stops a chat with a blocked contact before any conversation exists', async () => {
    lineGate.mockResolvedValue(
      err({ code: 'WHATSAPP_CONTACT_BLOCKED', message: 'x' } as never),
    )
    expectErr(
      await ContactConversationService.open('u1', 'ws1', { contact }),
      'WHATSAPP_CONTACT_BLOCKED',
    )
    expect(start).not.toHaveBeenCalled()
  })

  it('stops a chat blocked by the workspace communication blocklist', async () => {
    gate.mockResolvedValue(
      err({ code: 'CRM_COMMUNICATION_BLOCKED', message: 'x' } as never),
    )
    expectErr(
      await ContactConversationService.open('u1', 'ws1', { contact }),
      'CRM_COMMUNICATION_BLOCKED',
    )
    expect(start).not.toHaveBeenCalled()
  })

  it('does not apply the chat block to a call', async () => {
    expectOk(
      await ContactConversationService.open('u1', 'ws1', {
        contact,
        intent: 'call',
      }),
    )
    expect(gate).not.toHaveBeenCalled()
    expect(lineGate).not.toHaveBeenCalled()
  })

  it('passes along the opt-out of the contact', async () => {
    const result = expectOk(
      await ContactConversationService.open('u1', 'ws1', {
        contact: { ...contact, broadcastOptedOutAt: new Date() },
      }),
    )
    expect(result.optedOut).toBe(true)
  })

  it('passes along a refusal of the conversation service', async () => {
    start.mockResolvedValue(err(forbidden()))
    expectErr(
      await ContactConversationService.open('u1', 'ws1', { contact }),
      'FORBIDDEN',
    )
  })
})

describe('ContactConversationService.openByPhone', () => {
  it('reuses the contact of the number', async () => {
    const result = expectOk(
      await ContactConversationService.openByPhone('u1', 'ws1', {
        phone: '(11) 98888-7777',
        name: 'Ana',
      }),
    )
    expect(result.contactId).toBe('c1')
    expect(contactRepo.create).not.toHaveBeenCalled()
  })

  it('creates the contact when the number is new, without the lead label', async () => {
    contactRepo.findManyByWaIds.mockResolvedValue(ok([]))
    contactRepo.create.mockImplementation(async (data) =>
      ok(createFakeWhatsAppContact({ id: 'c2', ...data })),
    )
    const result = expectOk(
      await ContactConversationService.openByPhone('u1', 'ws1', {
        phone: '11988887777',
        name: 'Ana',
      }),
    )
    expect(result.contactId).toBe('c2')
    expect(contactRepo.create).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      waId: '5511988887777',
      name: 'Ana',
    })
  })

  it('requires Comunicação and the permission to start conversations', async () => {
    vi.mocked(assertModuleMember).mockResolvedValue(err(moduleDisabled()))
    expectErr(
      await ContactConversationService.openByPhone('u1', 'ws1', {
        phone: '11988887777',
      }),
      'MODULE_DISABLED',
    )
    expect(vi.mocked(assertModuleMember)).toHaveBeenCalledWith(
      'u1',
      'ws1',
      'COMMUNICATION',
      { resource: 'conversations', action: 'CREATE' },
    )
    expect(start).not.toHaveBeenCalled()
  })

  it('refuses a number that cannot be a WhatsApp phone', async () => {
    expectErr(
      await ContactConversationService.openByPhone('u1', 'ws1', {
        phone: '1234',
      }),
      'VALIDATION_ERROR',
    )
  })
})
