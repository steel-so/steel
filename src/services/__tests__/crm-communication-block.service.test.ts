import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/whatsapp-contact-block.repository')

import { WhatsAppContactBlockRepository } from '@/src/repositories/whatsapp-contact-block.repository'
import { CrmCommunicationBlockService } from '../crm-communication-block.service'

const blocks = vi.mocked(WhatsAppContactBlockRepository)
const contact = { waId: '5511988887777', broadcastOptedOutAt: null }

beforeEach(() => {
  vi.resetAllMocks()
  blocks.findActive.mockResolvedValue(ok(null))
})

describe('CrmCommunicationBlockService.assertCanMessage', () => {
  it('lets an unblocked contact through', async () => {
    const result = expectOk(
      await CrmCommunicationBlockService.assertCanMessage('conn1', contact),
    )
    expect(result).toEqual({ optedOut: false })
  })

  it('looks the block up on the chosen number, with or without the ninth digit', async () => {
    await CrmCommunicationBlockService.assertCanMessage('conn1', {
      ...contact,
      waId: '551188887777',
    })
    const [connectionId, waIds] = blocks.findActive.mock.calls[0] ?? []
    expect(connectionId).toBe('conn1')
    expect(waIds).toEqual(
      expect.arrayContaining(['551188887777', '5511988887777']),
    )
  })

  it('refuses a contact blocked on that number', async () => {
    blocks.findActive.mockResolvedValue(ok({ id: 'b1' } as never))
    expectErr(
      await CrmCommunicationBlockService.assertCanMessage('conn1', contact),
      'WHATSAPP_CONTACT_BLOCKED',
    )
  })

  it('reports a broadcast opt-out without refusing a 1:1 chat', async () => {
    const result = expectOk(
      await CrmCommunicationBlockService.assertCanMessage('conn1', {
        ...contact,
        broadcastOptedOutAt: new Date('2026-12-01T00:00:00Z'),
      }),
    )
    expect(result.optedOut).toBe(true)
  })

  it('propagates a lookup failure instead of letting the chat through', async () => {
    blocks.findActive.mockResolvedValue(err(databaseError('x')))
    expectErr(
      await CrmCommunicationBlockService.assertCanMessage('conn1', contact),
    )
  })
})
