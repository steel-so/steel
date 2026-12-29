import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr } from '@/src/__tests__/helpers/result.helpers'
import { notFound } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-company.repository')
vi.mock('@/src/repositories/crm-note.repository')
vi.mock('@/src/repositories/crm-person.repository')
vi.mock('@/src/repositories/crm-task.repository')
vi.mock('@/lib/axiom/audit')

import { CrmCompanyRepository } from '@/src/repositories/crm-company.repository'
import { CrmNoteRepository } from '@/src/repositories/crm-note.repository'
import { CrmPersonRepository } from '@/src/repositories/crm-person.repository'
import { CrmTaskRepository } from '@/src/repositories/crm-task.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { CrmNoteService } from '../crm-note.service'
import { CrmPersonService } from '../crm-person.service'
import { CrmTaskService } from '../crm-task.service'

const OTHER = { companyId: 'company-of-another-workspace' }

beforeEach(() => {
  vi.mocked(MembershipRepository.findByUserAndWorkspace).mockResolvedValue(
    ok(createFakeMembership({ role: 'OWNER' })),
  )
  vi.mocked(WorkspaceModuleAccessRepository.isEnabled).mockResolvedValue(
    ok(true),
  )
  vi.mocked(CrmCompanyRepository.findById).mockResolvedValue(
    err(notFound('Empresa')),
  )
  for (const repository of [
    CrmNoteRepository,
    CrmPersonRepository,
    CrmTaskRepository,
  ]) {
    vi.mocked(repository.findById).mockResolvedValue(
      ok({ id: 'r1', companyId: null } as never),
    )
  }
})

describe('CRM writes refuse a record of another workspace', () => {
  it('in tasks', async () => {
    const dto = { title: 'Ligar', ...OTHER } as never
    expectErr(
      await CrmTaskService.create('u1', 'ws1', dto),
      'RESOURCE_NOT_FOUND',
    )
    expectErr(
      await CrmTaskService.update('u1', 'ws1', 'r1', dto),
      'RESOURCE_NOT_FOUND',
    )
    expect(CrmTaskRepository.create).not.toHaveBeenCalled()
    expect(CrmTaskRepository.update).not.toHaveBeenCalled()
  })

  it('in notes', async () => {
    const dto = { title: 'Nota', ...OTHER } as never
    expectErr(
      await CrmNoteService.create('u1', 'ws1', dto),
      'RESOURCE_NOT_FOUND',
    )
    expectErr(
      await CrmNoteService.update('u1', 'ws1', 'r1', dto),
      'RESOURCE_NOT_FOUND',
    )
    expect(CrmNoteRepository.create).not.toHaveBeenCalled()
    expect(CrmNoteRepository.update).not.toHaveBeenCalled()
  })

  it('in people', async () => {
    const dto = { name: 'Ana', ...OTHER } as never
    expectErr(
      await CrmPersonService.create('u1', 'ws1', dto),
      'RESOURCE_NOT_FOUND',
    )
    expectErr(
      await CrmPersonService.update('u1', 'ws1', 'r1', dto),
      'RESOURCE_NOT_FOUND',
    )
    expect(CrmPersonRepository.create).not.toHaveBeenCalled()
    expect(CrmPersonRepository.update).not.toHaveBeenCalled()
  })
})
