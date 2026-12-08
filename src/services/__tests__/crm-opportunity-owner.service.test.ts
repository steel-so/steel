import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmSettings } from '@/src/__tests__/factories/crm-settings.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-opportunity-owner.repository')
vi.mock('@/src/repositories/crm-settings.repository')
vi.mock('@/src/services/crm-notifications')
vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import { CrmOpportunityOwnerRepository } from '@/src/repositories/crm-opportunity-owner.repository'
import { CrmSettingsRepository } from '@/src/repositories/crm-settings.repository'
import { notifyCrmOpportunityAssigned } from '../crm-notifications'
import { CrmOpportunityOwnerService } from '../crm-opportunity-owner.service'

const repo = vi.mocked(CrmOpportunityOwnerRepository)
const settingsRepo = vi.mocked(CrmSettingsRepository)

function settings(
  order: ('PORTFOLIO' | 'PRODUCT' | 'ROUND_ROBIN')[],
  pool: string[] = [],
) {
  settingsRepo.findByWorkspace.mockResolvedValue(
    ok(
      createFakeCrmSettings({
        workspaceId: 'ws1',
        opportunityOwnerStrategy: order,
        opportunityOwnerPool: pool,
      }),
    ),
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  repo.filterActiveMembers.mockImplementation(async (_ws, ids) => ok(ids))
  repo.findAccountOwners.mockResolvedValue(
    ok({ companyAccountOwnerId: null, contactCompanyAccountOwnerId: null }),
  )
  repo.findProductOwners.mockResolvedValue(ok(new Map()))
  repo.pickNext.mockResolvedValue(ok(null))
})

describe('CrmOpportunityOwnerService.resolveOwner()', () => {
  it('should resolve nothing when no rule is configured', async () => {
    settingsRepo.findByWorkspace.mockResolvedValue(ok(null))
    const result = await CrmOpportunityOwnerService.resolveOwner({
      workspaceId: 'ws1',
    })
    expect(expectOk(result)).toBeNull()
    expect(repo.findAccountOwners).not.toHaveBeenCalled()
  })

  it('should inherit the company account owner (portfolio)', async () => {
    settings(['PORTFOLIO', 'ROUND_ROBIN'], ['u9'])
    repo.findAccountOwners.mockResolvedValue(
      ok({ companyAccountOwnerId: 'u1', contactCompanyAccountOwnerId: null }),
    )
    const result = await CrmOpportunityOwnerService.resolveOwner({
      workspaceId: 'ws1',
      companyId: 'c1',
    })
    expect(expectOk(result)).toEqual({ ownerId: 'u1', strategy: 'PORTFOLIO' })
    expect(repo.pickNext).not.toHaveBeenCalled()
  })

  it('should inherit from the contact company when only the contact is given', async () => {
    settings(['PORTFOLIO'])
    repo.findAccountOwners.mockResolvedValue(
      ok({ companyAccountOwnerId: null, contactCompanyAccountOwnerId: 'u2' }),
    )
    const result = await CrmOpportunityOwnerService.resolveOwner({
      workspaceId: 'ws1',
      pointOfContactId: 'p1',
    })
    expect(expectOk(result)?.ownerId).toBe('u2')
  })

  it('should skip an inactive account owner and fall through', async () => {
    settings(['PORTFOLIO', 'PRODUCT'])
    repo.findAccountOwners.mockResolvedValue(
      ok({ companyAccountOwnerId: 'gone', contactCompanyAccountOwnerId: null }),
    )
    repo.filterActiveMembers.mockImplementation(async (_ws, ids) =>
      ok(ids.filter((id) => id !== 'gone')),
    )
    repo.findProductOwners.mockResolvedValue(ok(new Map([['p1', 'u3']])))
    const result = await CrmOpportunityOwnerService.resolveOwner({
      workspaceId: 'ws1',
      companyId: 'c1',
      productIds: ['p1'],
    })
    expect(expectOk(result)).toEqual({ ownerId: 'u3', strategy: 'PRODUCT' })
  })

  it('should use the owner of the first product with one', async () => {
    settings(['PRODUCT'])
    repo.findProductOwners.mockResolvedValue(
      ok(
        new Map<string, string | null>([
          ['p1', null],
          ['p2', 'u2'],
        ]),
      ),
    )
    const result = await CrmOpportunityOwnerService.resolveOwner({
      workspaceId: 'ws1',
      productIds: ['p1', 'p2'],
    })
    expect(expectOk(result)?.ownerId).toBe('u2')
  })

  it('should not look at products when there are none', async () => {
    settings(['PRODUCT'])
    const result = await CrmOpportunityOwnerService.resolveOwner({
      workspaceId: 'ws1',
    })
    expect(expectOk(result)).toBeNull()
    expect(repo.findProductOwners).not.toHaveBeenCalled()
  })

  it('should rotate only over active members of the pool', async () => {
    settings(['ROUND_ROBIN'], ['a', 'b', 'c'])
    repo.filterActiveMembers.mockImplementation(async (_ws, ids) =>
      ok(ids.filter((id) => id !== 'b')),
    )
    repo.pickNext.mockResolvedValue(ok('c'))
    const result = await CrmOpportunityOwnerService.resolveOwner({
      workspaceId: 'ws1',
    })
    expect(repo.pickNext).toHaveBeenCalledWith('ws1', 'OPPORTUNITY', ['a', 'c'])
    expect(expectOk(result)).toEqual({ ownerId: 'c', strategy: 'ROUND_ROBIN' })
  })

  it('should resolve nothing when the pool has no active member', async () => {
    settings(['ROUND_ROBIN'], ['a'])
    repo.filterActiveMembers.mockResolvedValue(ok([]))
    const result = await CrmOpportunityOwnerService.resolveOwner({
      workspaceId: 'ws1',
    })
    expect(expectOk(result)).toBeNull()
  })

  it('should propagate a settings failure', async () => {
    settingsRepo.findByWorkspace.mockResolvedValue(err(databaseError('boom')))
    const result = await CrmOpportunityOwnerService.resolveOwner({
      workspaceId: 'ws1',
    })
    expect(result.ok).toBe(false)
  })
})

describe('CrmOpportunityOwnerService.routeForCreate()', () => {
  it('should not route when an owner was given', async () => {
    settings(['ROUND_ROBIN'], ['a'])
    const routed = await CrmOpportunityOwnerService.routeForCreate({
      workspaceId: 'ws1',
      ownerId: 'manual',
    })
    expect(routed).toBeNull()
    expect(settingsRepo.findByWorkspace).not.toHaveBeenCalled()
  })

  it('should swallow failures so the creation goes on', async () => {
    settingsRepo.findByWorkspace.mockResolvedValue(err(databaseError('boom')))
    expect(
      await CrmOpportunityOwnerService.routeForCreate({ workspaceId: 'ws1' }),
    ).toBeNull()
  })
})

describe('CrmOpportunityOwnerService.notifyRouted()', () => {
  it('should notify the routed owner with the strategy', () => {
    CrmOpportunityOwnerService.notifyRouted({
      workspaceId: 'ws1',
      opportunity: { id: 'o1', name: 'Deal' },
      routed: { ownerId: 'u1', strategy: 'ROUND_ROBIN' },
      actorId: 'actor',
    })
    expect(notifyCrmOpportunityAssigned).toHaveBeenCalledWith({
      workspaceId: 'ws1',
      opportunity: { id: 'o1', name: 'Deal' },
      ownerId: 'u1',
      actorId: 'actor',
      routedBy: 'ROUND_ROBIN',
    })
  })
})
