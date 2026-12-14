import type { Role } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'
import {
  createFakeCrmMailingList,
  createFakeCrmMailingListMember,
} from '@/src/__tests__/factories/crm-email-marketing.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden, notFound } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-mailing-list.repository')
vi.mock('@/src/repositories/crm-email-opt-out.repository')
vi.mock('../crm-lead.service', () => ({
  CrmLeadService: { closeLost: vi.fn() },
}))

import { auditMutation } from '@/lib/axiom/audit'
import { CrmEmailOptOutRepository } from '@/src/repositories/crm-email-opt-out.repository'
import {
  CrmMailingListMemberRepository,
  CrmMailingListRepository,
} from '@/src/repositories/crm-mailing-list.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { CrmLeadService } from '../crm-lead.service'
import { CrmMailingListService } from '../crm-mailing-list.service'

const mockedMembershipRepo = vi.mocked(MembershipRepository)
const mockedListRepo = vi.mocked(CrmMailingListRepository)
const mockedMemberRepo = vi.mocked(CrmMailingListMemberRepository)
const mockedModuleAccess = vi.mocked(WorkspaceModuleAccessRepository)
const mockedAudit = vi.mocked(auditMutation)
const mockedOptOut = vi.mocked(CrmEmailOptOutRepository)
const mockedLeadService = vi.mocked(CrmLeadService)

function asRole(role: Role) {
  mockedMembershipRepo.findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role })),
  )
}

const list = createFakeCrmMailingList({ id: 'l1', workspaceId: 'ws1' })
const member = createFakeCrmMailingListMember({
  id: 'm1',
  mailingListId: 'l1',
  email: 'jane@acme.com',
})

describe('CrmMailingListService', () => {
  describe('authorization', () => {
    it('should return FORBIDDEN for a non-member', async () => {
      mockedMembershipRepo.findByUserAndWorkspace.mockResolvedValue(ok(null))
      expectErr(await CrmMailingListService.list('u1', 'ws1'), 'FORBIDDEN')
      expect(mockedListRepo.listByWorkspace).not.toHaveBeenCalled()
    })

    it('should return MODULE_DISABLED when the CRM is off', async () => {
      asRole('OWNER')
      mockedModuleAccess.isEnabled.mockResolvedValueOnce(ok(false))
      expectErr(
        await CrmMailingListService.list('u1', 'ws1'),
        'MODULE_DISABLED',
      )
    })

    it('should block every action on a suspended workspace', async () => {
      mockedMembershipRepo.findByUserAndWorkspace.mockResolvedValue(
        ok(
          createFakeMembership({ role: 'OWNER', workspaceStatus: 'SUSPENDED' }),
        ),
      )
      expectErr(
        await CrmMailingListService.create('u1', 'ws1', { name: 'X' }),
        'WORKSPACE_SUSPENDED',
      )
    })

    it('should forbid a MEMBER from deleting a list', async () => {
      asRole('MEMBER')
      expectErr(
        await CrmMailingListService.remove('u1', 'ws1', 'l1'),
        'FORBIDDEN',
      )
      expect(mockedListRepo.softDelete).not.toHaveBeenCalled()
    })

    it.each([
      [
        'create',
        () => CrmMailingListService.create('u1', 'ws1', { name: 'X' }),
      ],
      [
        'update',
        () => CrmMailingListService.update('u1', 'ws1', 'l1', { name: 'X' }),
      ],
      ['remove', () => CrmMailingListService.remove('u1', 'ws1', 'l1')],
      [
        'addMember',
        () =>
          CrmMailingListService.addMember('u1', 'ws1', 'l1', {
            email: 'a@acme.com',
          }),
      ],
      [
        'removeMember',
        () => CrmMailingListService.removeMember('u1', 'ws1', 'l1', 'm1'),
      ],
    ])('should forbid a VIEWER from %s', async (_name, call) => {
      asRole('VIEWER')
      expectErr(await call(), 'FORBIDDEN')
      expect(mockedListRepo.findById).not.toHaveBeenCalled()
      expect(mockedListRepo.create).not.toHaveBeenCalled()
    })

    it.each([
      [
        'listMembers',
        () => CrmMailingListService.listMembers('u1', 'ws1', 'l1'),
      ],
    ])('should return FORBIDDEN on %s for a non-member', async (_n, call) => {
      mockedMembershipRepo.findByUserAndWorkspace.mockResolvedValue(ok(null))
      expectErr(await call(), 'FORBIDDEN')
    })
  })

  describe('list()', () => {
    it('should list the workspace lists for a VIEWER', async () => {
      asRole('VIEWER')
      mockedListRepo.listByWorkspace.mockResolvedValue(
        ok([{ ...list, _count: { members: 0 } }]),
      )

      const dtos = expectOk(await CrmMailingListService.list('u1', 'ws1'))
      expect(dtos).toHaveLength(1)
      expect(dtos[0].id).toBe('l1')
      expect(mockedListRepo.listByWorkspace).toHaveBeenCalledWith('ws1', {})
    })

    it('should propagate repository errors', async () => {
      asRole('MEMBER')
      mockedListRepo.listByWorkspace.mockResolvedValue(err(databaseError()))
      expectErr(await CrmMailingListService.list('u1', 'ws1'), 'DATABASE_ERROR')
    })
  })

  describe('create()', () => {
    it('should create the list owned by the actor and audit it', async () => {
      asRole('MEMBER')
      mockedListRepo.create.mockResolvedValue(ok(list))

      const dto = expectOk(
        await CrmMailingListService.create('u1', 'ws1', {
          name: 'Newsletter',
          description: 'Mensal',
        }),
      )
      expect(dto.id).toBe('l1')
      expect(mockedListRepo.create).toHaveBeenCalledWith({
        workspaceId: 'ws1',
        createdById: 'u1',
        name: 'Newsletter',
        description: 'Mensal',
      })
      expect(mockedAudit).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'create', targetId: 'l1' }),
      )
    })

    it('should audit a failure and propagate the repository error', async () => {
      asRole('MEMBER')
      mockedListRepo.create.mockResolvedValue(err(databaseError()))

      expectErr(
        await CrmMailingListService.create('u1', 'ws1', { name: 'X' }),
        'DATABASE_ERROR',
      )
      expect(mockedAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          outcome: 'failure',
          reason: 'DATABASE_ERROR',
        }),
      )
    })
  })

  describe('update()', () => {
    it('should update an existing list', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedListRepo.update.mockResolvedValue(ok({ ...list, name: 'Novo' }))

      const dto = expectOk(
        await CrmMailingListService.update('u1', 'ws1', 'l1', { name: 'Novo' }),
      )
      expect(dto.name).toBe('Novo')
      expect(mockedListRepo.findById).toHaveBeenCalledWith('l1', 'ws1')
      expect(mockedAudit).toHaveBeenCalledWith(
        expect.objectContaining({ meta: { fields: ['name'] } }),
      )
    })

    it('should return not found for a list outside the workspace', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(err(notFound('CrmMailingList')))

      expectErr(
        await CrmMailingListService.update('u1', 'ws1', 'l1', { name: 'X' }),
        'RESOURCE_NOT_FOUND',
      )
      expect(mockedListRepo.update).not.toHaveBeenCalled()
    })

    it('should propagate update errors', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedListRepo.update.mockResolvedValue(err(databaseError()))
      expectErr(
        await CrmMailingListService.update('u1', 'ws1', 'l1', { name: 'X' }),
        'DATABASE_ERROR',
      )
      expect(mockedAudit).not.toHaveBeenCalled()
    })
  })

  describe('remove()', () => {
    it('should soft-delete the list for an ADMIN', async () => {
      asRole('ADMIN')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedListRepo.softDelete.mockResolvedValue(ok(undefined as never))

      expectOk(await CrmMailingListService.remove('u1', 'ws1', 'l1'))
      expect(mockedListRepo.softDelete).toHaveBeenCalledWith('l1')
      expect(mockedAudit).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'delete', targetId: 'l1' }),
      )
    })

    it('should return not found for a missing list', async () => {
      asRole('OWNER')
      mockedListRepo.findById.mockResolvedValue(err(notFound('CrmMailingList')))
      expectErr(
        await CrmMailingListService.remove('u1', 'ws1', 'l1'),
        'RESOURCE_NOT_FOUND',
      )
      expect(mockedListRepo.softDelete).not.toHaveBeenCalled()
    })

    it('should propagate soft-delete errors', async () => {
      asRole('OWNER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedListRepo.softDelete.mockResolvedValue(err(databaseError()))
      expectErr(
        await CrmMailingListService.remove('u1', 'ws1', 'l1'),
        'DATABASE_ERROR',
      )
    })
  })

  describe('listMembers()', () => {
    it('should list members of a list in the workspace', async () => {
      asRole('VIEWER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedMemberRepo.listByList.mockResolvedValue(ok([member]))
      mockedMemberRepo.campaignStats.mockResolvedValue(
        ok({
          byEmail: new Map([['jane@acme.com', { sent: 3, read: 2 }]]),
          byPerson: new Map(),
        }),
      )

      const dtos = expectOk(
        await CrmMailingListService.listMembers('u1', 'ws1', 'l1'),
      )
      expect(dtos.map((d) => d.email)).toEqual(['jane@acme.com'])
      expect(dtos[0]).toMatchObject({ campaignsSent: 3, campaignsRead: 2 })
      expect(mockedMemberRepo.campaignStats).toHaveBeenCalledTimes(1)
    })

    it('should not leak members of a list from another workspace', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(err(notFound('CrmMailingList')))
      expectErr(
        await CrmMailingListService.listMembers('u1', 'ws1', 'l1'),
        'RESOURCE_NOT_FOUND',
      )
      expect(mockedMemberRepo.listByList).not.toHaveBeenCalled()
    })

    it('should propagate repository errors', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedMemberRepo.listByList.mockResolvedValue(err(databaseError()))
      expectErr(
        await CrmMailingListService.listMembers('u1', 'ws1', 'l1'),
        'DATABASE_ERROR',
      )
    })
  })

  describe('addMember()', () => {
    it('should add a member and audit the address', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedMemberRepo.add.mockResolvedValue(ok(member))

      const dto = expectOk(
        await CrmMailingListService.addMember('u1', 'ws1', 'l1', {
          email: 'jane@acme.com',
          name: 'Jane',
          personId: 'p1',
        }),
      )
      expect(dto.id).toBe('m1')
      expect(mockedMemberRepo.add).toHaveBeenCalledWith({
        mailingListId: 'l1',
        email: 'jane@acme.com',
        name: 'Jane',
        personId: 'p1',
      })
      expect(mockedAudit).toHaveBeenCalledWith(
        expect.objectContaining({ meta: { memberAdded: 'jane@acme.com' } }),
      )
    })

    it('should return not found for a missing list', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(err(notFound('CrmMailingList')))
      expectErr(
        await CrmMailingListService.addMember('u1', 'ws1', 'l1', {
          email: 'a@acme.com',
        }),
        'RESOURCE_NOT_FOUND',
      )
      expect(mockedMemberRepo.add).not.toHaveBeenCalled()
    })

    it('should propagate add errors', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedMemberRepo.add.mockResolvedValue(err(databaseError()))
      expectErr(
        await CrmMailingListService.addMember('u1', 'ws1', 'l1', {
          email: 'a@acme.com',
        }),
        'DATABASE_ERROR',
      )
      expect(mockedAudit).not.toHaveBeenCalled()
    })
  })

  describe('removeMember()', () => {
    function setupRemove(leadIds: string[] = []) {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedMemberRepo.findById.mockResolvedValue(ok(member))
      mockedMemberRepo.findContactsByEmail.mockResolvedValue(
        ok({ personIds: ['p1'], leadIds }),
      )
      mockedOptOut.upsert.mockResolvedValue(
        ok({ optOut: {} as never, created: true }),
      )
      mockedMemberRepo.remove.mockResolvedValue(ok(undefined as never))
    }

    it('should flag the address, close open leads and remove the member', async () => {
      setupRemove(['lead1', 'lead2'])
      mockedLeadService.closeLost
        .mockResolvedValueOnce(ok({} as never))
        .mockResolvedValueOnce(err(forbidden()))

      expectOk(
        await CrmMailingListService.removeMember('u1', 'ws1', 'l1', 'm1'),
      )
      expect(mockedOptOut.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          workspaceId: 'ws1',
          email: 'jane@acme.com',
          personId: 'p1',
          source: 'DISQUALIFIED',
        }),
      )
      expect(mockedLeadService.closeLost).toHaveBeenCalledWith(
        'u1',
        'ws1',
        'lead1',
        expect.objectContaining({ lossReason: 'NO_INTEREST' }),
      )
      expect(mockedMemberRepo.remove).toHaveBeenCalledWith('m1')
      expect(mockedAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          meta: expect.objectContaining({
            memberRemoved: 'm1',
            disqualified: true,
            leadsFound: 2,
            leadsClosed: 1,
          }),
        }),
      )
    })

    it('should return not found for a missing list', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(err(notFound('CrmMailingList')))
      expectErr(
        await CrmMailingListService.removeMember('u1', 'ws1', 'l1', 'm1'),
        'RESOURCE_NOT_FOUND',
      )
      expect(mockedMemberRepo.remove).not.toHaveBeenCalled()
    })

    it('should not remove the member when flagging the address fails', async () => {
      setupRemove()
      mockedOptOut.upsert.mockResolvedValue(err(databaseError()))
      expectErr(
        await CrmMailingListService.removeMember('u1', 'ws1', 'l1', 'm1'),
        'DATABASE_ERROR',
      )
      expect(mockedMemberRepo.remove).not.toHaveBeenCalled()
    })

    it('should propagate remove errors', async () => {
      setupRemove()
      mockedMemberRepo.remove.mockResolvedValue(err(databaseError()))
      expectErr(
        await CrmMailingListService.removeMember('u1', 'ws1', 'l1', 'm1'),
        'DATABASE_ERROR',
      )
    })
  })
  describe('archive, rating and duplicate', () => {
    it('should archive a list and clear the flag on restore', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedListRepo.update.mockResolvedValue(ok(list))

      expectOk(
        await CrmMailingListService.update('u1', 'ws1', 'l1', {
          archived: true,
          rating: 8,
        }),
      )
      expect(mockedListRepo.update).toHaveBeenLastCalledWith(
        'l1',
        expect.objectContaining({ archivedAt: expect.any(Date), rating: 8 }),
      )

      await CrmMailingListService.update('u1', 'ws1', 'l1', {
        archived: false,
      })
      expect(mockedListRepo.update).toHaveBeenLastCalledWith(
        'l1',
        expect.objectContaining({ archivedAt: null }),
      )
    })

    it('should leave archivedAt untouched when archived is omitted', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedListRepo.update.mockResolvedValue(ok(list))
      await CrmMailingListService.update('u1', 'ws1', 'l1', { name: 'Novo' })
      expect(mockedListRepo.update).toHaveBeenLastCalledWith(
        'l1',
        expect.objectContaining({ archivedAt: undefined }),
      )
    })

    it('should duplicate with a default "(cópia)" name', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedListRepo.duplicate.mockResolvedValue(
        ok({ ...list, id: 'l2', _count: { members: 3 } }),
      )

      const dto = expectOk(
        await CrmMailingListService.duplicate('u1', 'ws1', 'l1', {
          includeMembers: true,
        }),
      )
      expect(dto.id).toBe('l2')
      expect(dto.memberCount).toBe(3)
      expect(mockedListRepo.duplicate).toHaveBeenCalledWith(list, {
        name: `${list.name} (cópia)`,
        createdById: 'u1',
        includeMembers: true,
      })
    })

    it('should forbid a VIEWER from duplicating', async () => {
      asRole('VIEWER')
      expectErr(
        await CrmMailingListService.duplicate('u1', 'ws1', 'l1', {
          includeMembers: false,
        }),
        'FORBIDDEN',
      )
    })
  })

  describe('importMembers()', () => {
    it('should normalise, dedupe and report invalid and skipped rows', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedMemberRepo.addMany.mockResolvedValue(ok(1))

      const result = expectOk(
        await CrmMailingListService.importMembers('u1', 'ws1', 'l1', {
          members: [
            { email: ' A@Acme.com ' },
            { email: 'a@acme.com' },
            { email: 'b@acme.com' },
            { email: 'broken' },
          ],
        }),
      )
      expect(mockedMemberRepo.addMany).toHaveBeenCalledWith('l1', [
        { email: 'a@acme.com', phone: undefined },
        { email: 'b@acme.com', phone: undefined },
      ])
      expect(result).toEqual({ added: 1, skipped: 2, invalid: 1 })
    })

    const snap = (leadId: string, email: string) => ({
      leadId,
      name: `Lead ${leadId}`,
      email,
      phone: null,
      company: 'Acme',
      city: 'Recife',
      state: 'PE',
      origin: 'Apollo',
      temperature: 'HOT' as const,
      leadStage: 'QUALIFIED' as const,
    })

    it('should add many CRM leads in one batch using lead snapshots', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedMemberRepo.findLeadSnapshots.mockResolvedValue(
        ok([snap('l1', 'a@acme.com'), snap('l2', 'b@acme.com')]),
      )
      mockedMemberRepo.addMany.mockResolvedValue(ok(2))

      const result = expectOk(
        await CrmMailingListService.importMembers('u1', 'ws1', 'l1', {
          members: [
            { email: 'a@acme.com', leadId: 'l1' },
            { email: 'b@acme.com', leadId: 'l2', company: 'Outra' },
          ],
        }),
      )
      expect(mockedMemberRepo.findLeadSnapshots).toHaveBeenCalledTimes(1)
      expect(mockedMemberRepo.findLeadSnapshots).toHaveBeenCalledWith('ws1', [
        'l1',
        'l2',
      ])
      expect(mockedMemberRepo.addMany).toHaveBeenCalledWith('l1', [
        expect.objectContaining({
          leadId: 'l1',
          name: 'Lead l1',
          company: 'Acme',
          leadStage: 'QUALIFIED',
        }),
        expect.objectContaining({ leadId: 'l2', company: 'Outra' }),
      ])
      expect(result).toEqual({ added: 2, skipped: 0, invalid: 0 })
    })

    it('should refuse a lead from another workspace', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedMemberRepo.findLeadSnapshots.mockResolvedValue(
        ok([snap('l1', 'a@acme.com')]),
      )
      mockedMemberRepo.addMany.mockResolvedValue(ok(1))

      const result = expectOk(
        await CrmMailingListService.importMembers('u1', 'ws1', 'l1', {
          members: [
            { email: 'a@acme.com', leadId: 'l1' },
            { email: 'x@other.com', leadId: 'foreign' },
          ],
        }),
      )
      const rows = mockedMemberRepo.addMany.mock.calls[0]?.[1]
      expect(rows).toHaveLength(1)
      expect(rows?.[0]?.leadId).toBe('l1')
      expect(result).toEqual({ added: 1, skipped: 0, invalid: 1 })
    })

    it('should reject a batch where every lead is outside the workspace', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedMemberRepo.findLeadSnapshots.mockResolvedValue(ok([]))
      expectErr(
        await CrmMailingListService.importMembers('u1', 'ws1', 'l1', {
          members: [{ email: 'x@other.com', leadId: 'foreign' }],
        }),
        'BAD_REQUEST',
      )
      expect(mockedMemberRepo.addMany).not.toHaveBeenCalled()
    })

    it('should skip duplicates and members already in the list', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedMemberRepo.findLeadSnapshots.mockResolvedValue(
        ok([snap('l1', 'a@acme.com'), snap('l2', 'b@acme.com')]),
      )
      mockedMemberRepo.addMany.mockResolvedValue(ok(1))

      const result = expectOk(
        await CrmMailingListService.importMembers('u1', 'ws1', 'l1', {
          members: [
            { email: 'a@acme.com', leadId: 'l1' },
            { email: 'A@acme.com', leadId: 'l1' },
            { email: 'b@acme.com', leadId: 'l2' },
          ],
        }),
      )
      expect(mockedMemberRepo.addMany.mock.calls[0]?.[1]).toHaveLength(2)
      expect(result).toEqual({ added: 1, skipped: 2, invalid: 0 })
    })

    it('should reject a file with no valid contact', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      expectErr(
        await CrmMailingListService.importMembers('u1', 'ws1', 'l1', {
          members: [{ email: 'broken' }],
        }),
        'BAD_REQUEST',
      )
      expect(mockedMemberRepo.addMany).not.toHaveBeenCalled()
    })
  })

  describe('members: status, lead snapshot and export', () => {
    it('should fill segmentation fields from the lead when adding', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedMemberRepo.findLeadSnapshots.mockResolvedValue(
        ok([
          {
            leadId: 'lead1',
            name: 'Lead Um',
            email: 'um@acme.com',
            phone: null,
            company: 'Acme',
            city: 'Recife',
            state: 'PE',
            origin: 'Apollo',
            temperature: 'HOT',
            leadStage: 'QUALIFIED',
          },
        ]),
      )
      mockedMemberRepo.add.mockResolvedValue(ok(member))

      expectOk(
        await CrmMailingListService.addMember('u1', 'ws1', 'l1', {
          email: 'um@acme.com',
          leadId: 'lead1',
          company: 'Outra',
        }),
      )
      expect(mockedMemberRepo.add).toHaveBeenCalledWith(
        expect.objectContaining({
          leadId: 'lead1',
          name: 'Lead Um',
          company: 'Outra',
          city: 'Recife',
          origin: 'Apollo',
          temperature: 'HOT',
          leadStage: 'QUALIFIED',
        }),
      )
    })

    it('should update the member status', async () => {
      asRole('MEMBER')
      mockedListRepo.findById.mockResolvedValue(ok(list))
      mockedMemberRepo.findById.mockResolvedValue(ok(member))
      mockedMemberRepo.update.mockResolvedValue(
        ok({ ...member, status: 'BLOCKED' }),
      )

      const dto = expectOk(
        await CrmMailingListService.updateMember('u1', 'ws1', 'l1', 'm1', {
          status: 'BLOCKED',
        }),
      )
      expect(dto.status).toBe('BLOCKED')
    })

    it('should export a CSV named after the list', async () => {
      asRole('VIEWER')
      mockedListRepo.findById.mockResolvedValue(
        ok({ ...list, name: 'Clientes VIP — São Paulo' }),
      )
      mockedMemberRepo.listByList.mockResolvedValue(ok([member]))

      const { filename, csv } = expectOk(
        await CrmMailingListService.exportMembers('u1', 'ws1', 'l1', {
          status: 'ACTIVE',
        }),
      )
      expect(filename).toBe('clientes-vip-sao-paulo.csv')
      expect(csv).toContain('jane@acme.com')
      expect(mockedMemberRepo.listByList).toHaveBeenCalledWith('l1', {
        status: 'ACTIVE',
      })
    })
  })
})
