import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/steel-agent.repository')
vi.mock('@/src/services/steel-agent-notifications', () => ({
  notifyAgentOwnerConsent: vi.fn(async () => 1),
}))

import { MembershipRepository } from '@/src/repositories/membership.repository'
import { SteelAgentRepository } from '@/src/repositories/steel-agent.repository'
import { notifyAgentOwnerConsent } from '@/src/services/steel-agent-notifications'
import { requireConsentForEdit } from '../steel-agent-consent'

const memberships = vi.mocked(MembershipRepository)
const agents = vi.mocked(SteelAgentRepository)
const notify = vi.mocked(notifyAgentOwnerConsent)

const AGENT = {
  id: 'agent1',
  workspaceId: 'ws1',
  name: 'Triagem',
  ownerId: 'owner1',
}

beforeEach(() => {
  vi.clearAllMocks()
  agents.withdrawOwnerConsent.mockResolvedValue(ok(true))
})

describe('requireConsentForEdit', () => {
  it('should keep the acceptance when the owner edits', async () => {
    expectOk(await requireConsentForEdit(AGENT, 'owner1'))
    expect(agents.withdrawOwnerConsent).not.toHaveBeenCalled()
  })

  it.each(['OWNER', 'ADMIN'] as const)(
    'should keep the acceptance when an %s edits',
    async (role) => {
      memberships.findByUserAndWorkspace.mockResolvedValue(
        ok(createFakeMembership({ role }) as never),
      )
      expectOk(await requireConsentForEdit(AGENT, 'editor1'))
      expect(agents.withdrawOwnerConsent).not.toHaveBeenCalled()
    },
  )

  it('should ask the owner again when a member edits', async () => {
    memberships.findByUserAndWorkspace.mockResolvedValue(
      ok(createFakeMembership({ role: 'MEMBER' }) as never),
    )
    expectOk(await requireConsentForEdit(AGENT, 'editor1'))
    expect(agents.withdrawOwnerConsent).toHaveBeenCalledWith('agent1')
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ ownerId: 'owner1', changed: true }),
    )
  })

  it('should not trust an author who left or is unknown', async () => {
    memberships.findByUserAndWorkspace.mockResolvedValue(ok(null))
    expectOk(await requireConsentForEdit(AGENT, 'gone'))
    expectOk(await requireConsentForEdit(AGENT, null))
    expect(agents.withdrawOwnerConsent).toHaveBeenCalledTimes(2)
  })

  it('should not notify twice while the acceptance is pending', async () => {
    agents.withdrawOwnerConsent.mockResolvedValue(ok(false))
    expectOk(await requireConsentForEdit(AGENT, null))
    expect(notify).not.toHaveBeenCalled()
  })

  it('should fail closed', async () => {
    memberships.findByUserAndWorkspace.mockResolvedValue(
      err(databaseError('x')),
    )
    expectErr(await requireConsentForEdit(AGENT, 'editor1'), 'DATABASE_ERROR')
    agents.withdrawOwnerConsent.mockResolvedValue(err(databaseError('x')))
    expectErr(await requireConsentForEdit(AGENT, null), 'DATABASE_ERROR')
  })
})
