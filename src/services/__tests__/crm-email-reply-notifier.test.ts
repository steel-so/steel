import { beforeEach, describe, expect, it, vi } from 'vitest'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/logger')
vi.mock('@/src/repositories/crm-lead-funnel.repository')
vi.mock('@/src/repositories/crm-lead.repository')
vi.mock('../crm-notification-helpers')

import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadFunnelRepository } from '@/src/repositories/crm-lead-funnel.repository'
import { CrmEmailReplyNotifier } from '../crm-email-reply-notifier'
import { notifyCrmLeadReplied } from '../crm-notification-helpers'

const funnel = vi.mocked(CrmLeadFunnelRepository)
const leads = vi.mocked(CrmLeadRepository)
const notify = vi.mocked(notifyCrmLeadReplied)

const input = {
  workspaceId: 'ws1',
  messageId: 'm1',
  fromEmail: 'jane@acme.com',
  subject: 'Re: Proposta',
  snippet: 'Pode me ligar?',
}

beforeEach(() => {
  vi.clearAllMocks()
  funnel.findLeadId.mockResolvedValue(ok('l1'))
  leads.findById.mockResolvedValue(
    ok({ id: 'l1', name: 'Acme', ownerId: 'u1' } as never),
  )
  notify.mockResolvedValue(1)
})

describe('CrmEmailReplyNotifier', () => {
  it('should notify the lead owner with the e-mail channel and the message id', async () => {
    await expect(CrmEmailReplyNotifier.notify(input)).resolves.toBe(1)
    expect(funnel.findLeadId).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: 'ws1', email: 'jane@acme.com' }),
    )
    expect(notify).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      leadId: 'l1',
      leadName: 'Acme',
      ownerId: 'u1',
      channel: 'EMAIL',
      messageId: 'm1',
      snippet: 'Pode me ligar?',
    })
  })

  it('should fall back to the subject when there is no snippet', async () => {
    await CrmEmailReplyNotifier.notify({ ...input, snippet: undefined })
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ snippet: 'Re: Proposta' }),
    )
  })

  it.each([
    ['a bounce', { fromEmail: 'mailer-daemon@acme.com' }],
    ['an auto-reply', { subject: 'Resposta automática: Proposta' }],
    ['an out-of-office note', { subject: 'Out of office' }],
  ])('should ignore %s', async (_label, override) => {
    await expect(
      CrmEmailReplyNotifier.notify({ ...input, ...override }),
    ).resolves.toBe(0)
    expect(funnel.findLeadId).not.toHaveBeenCalled()
    expect(notify).not.toHaveBeenCalled()
  })

  it('should do nothing when the sender is not an open lead', async () => {
    funnel.findLeadId.mockResolvedValue(ok(null))
    await expect(CrmEmailReplyNotifier.notify(input)).resolves.toBe(0)
    expect(notify).not.toHaveBeenCalled()
  })

  it('should do nothing when the lead cannot be read', async () => {
    leads.findById.mockResolvedValue(err(databaseError()))
    await expect(CrmEmailReplyNotifier.notify(input)).resolves.toBe(0)
    expect(notify).not.toHaveBeenCalled()
  })

  it('should never throw', async () => {
    funnel.findLeadId.mockRejectedValue(new Error('boom'))
    await expect(CrmEmailReplyNotifier.notify(input)).resolves.toBe(0)
  })
})
