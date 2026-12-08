import type { CrmStickyNote, Role } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { notFound } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-sticky-note.repository')
vi.mock('@/lib/axiom/audit')

import { CrmStickyNoteRepository } from '@/src/repositories/crm-sticky-note.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { CrmStickyNoteService } from '../crm-sticky-note.service'

const mockedMembershipRepo = vi.mocked(MembershipRepository)
const mockedRepo = vi.mocked(CrmStickyNoteRepository)
const mockedModuleAccess = vi.mocked(WorkspaceModuleAccessRepository)

function asRole(role: Role) {
  mockedMembershipRepo.findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role })),
  )
}

function fakeNote(overrides?: Partial<CrmStickyNote>): CrmStickyNote {
  const now = new Date()
  return {
    id: 's1',
    content: { type: 'doc', content: [] },
    color: 'YELLOW',
    workspaceId: 'ws1',
    createdById: 'author',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  mockedModuleAccess.isEnabled.mockResolvedValue(ok(true))
})

describe('CrmStickyNoteService', () => {
  it('should list the workspace notes for any member', async () => {
    asRole('MEMBER')
    mockedRepo.listByWorkspace.mockResolvedValue(
      ok([fakeNote({ id: 'a' }), fakeNote({ id: 'b' })]),
    )

    const dtos = expectOk(await CrmStickyNoteService.list('u1', 'ws1'))

    expect(dtos.map((dto) => dto.id)).toEqual(['a', 'b'])
    expect(mockedRepo.listByWorkspace).toHaveBeenCalledWith('ws1')
  })

  it('should create a note authored by the actor', async () => {
    asRole('MEMBER')
    mockedRepo.create.mockResolvedValue(ok(fakeNote({ createdById: 'u1' })))

    const dto = expectOk(await CrmStickyNoteService.create('u1', 'ws1', {}))

    expect(dto.createdById).toBe('u1')
    expect(mockedRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: 'ws1', createdById: 'u1' }),
    )
  })

  it('should let another member edit a note', async () => {
    asRole('MEMBER')
    mockedRepo.findById.mockResolvedValue(ok(fakeNote()))
    mockedRepo.update.mockResolvedValue(ok(fakeNote({ color: 'BLUE' })))

    const dto = expectOk(
      await CrmStickyNoteService.update('someone-else', 'ws1', 's1', {
        color: 'BLUE',
      }),
    )

    expect(dto.color).toBe('BLUE')
  })

  it('should forbid deleting a note of someone else for a plain member', async () => {
    asRole('MEMBER')
    mockedRepo.findById.mockResolvedValue(ok(fakeNote()))

    expectErr(
      await CrmStickyNoteService.delete('someone-else', 'ws1', 's1'),
      'FORBIDDEN',
    )
    expect(mockedRepo.delete).not.toHaveBeenCalled()
  })

  it('should let the author delete their own note', async () => {
    asRole('MEMBER')
    mockedRepo.findById.mockResolvedValue(ok(fakeNote()))
    mockedRepo.delete.mockResolvedValue(ok(undefined))

    expectOk(await CrmStickyNoteService.delete('author', 'ws1', 's1'))
    expect(mockedRepo.delete).toHaveBeenCalledWith('s1')
  })

  it('should let an owner delete any note', async () => {
    asRole('OWNER')
    mockedRepo.findById.mockResolvedValue(ok(fakeNote()))
    mockedRepo.delete.mockResolvedValue(ok(undefined))

    expectOk(await CrmStickyNoteService.delete('owner', 'ws1', 's1'))
  })

  describe('failure paths', () => {
    const boom = err(notFound('CrmStickyNote'))

    it('should propagate a list failure', async () => {
      asRole('MEMBER')
      mockedRepo.listByWorkspace.mockResolvedValue(boom)
      expectErr(await CrmStickyNoteService.list('u1', 'ws1'))
    })

    it('should propagate a create failure', async () => {
      asRole('MEMBER')
      mockedRepo.create.mockResolvedValue(boom)
      expectErr(await CrmStickyNoteService.create('u1', 'ws1', {}))
    })

    it('should propagate update lookup and write failures', async () => {
      asRole('MEMBER')
      mockedRepo.findById.mockResolvedValue(boom)
      expectErr(await CrmStickyNoteService.update('u1', 'ws1', 's1', {}))

      mockedRepo.findById.mockResolvedValue(ok(fakeNote()))
      mockedRepo.update.mockResolvedValue(boom)
      expectErr(await CrmStickyNoteService.update('u1', 'ws1', 's1', {}))
    })

    it('should propagate delete lookup and write failures', async () => {
      asRole('OWNER')
      mockedRepo.findById.mockResolvedValue(boom)
      expectErr(await CrmStickyNoteService.delete('u1', 'ws1', 's1'))

      mockedRepo.findById.mockResolvedValue(ok(fakeNote()))
      mockedRepo.delete.mockResolvedValue(boom)
      expectErr(await CrmStickyNoteService.delete('u1', 'ws1', 's1'))
    })
  })
})
