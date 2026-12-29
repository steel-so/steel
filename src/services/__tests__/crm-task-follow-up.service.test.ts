import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmTask } from '@/src/__tests__/factories/crm-task.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'

vi.mock('@/src/services/crm-linked-records', () => ({
  assertLinkedRecords: vi.fn(async () => ({ ok: true, value: true })),
}))
vi.mock('@/src/services/crm-notifications')
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-task.repository')
vi.mock('@/src/repositories/crm-activity.repository')
vi.mock('@/src/services/crm-workflow-dispatcher')
vi.mock('@/lib/axiom/audit')

import { CrmActivityRepository } from '@/src/repositories/crm-activity.repository'
import { CrmTaskRepository } from '@/src/repositories/crm-task.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { CrmTaskService } from '../crm-task.service'
import { dispatchCrmWorkflowRecordEvent } from '../crm-workflow-dispatcher'

const taskRepo = vi.mocked(CrmTaskRepository)

const dueDate = new Date('2026-12-14T12:00:00.000Z')

beforeEach(() => {
  vi.mocked(MembershipRepository).findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role: 'MEMBER' })),
  )
  vi.mocked(WorkspaceModuleAccessRepository).isEnabled.mockResolvedValue(
    ok(true),
  )
  vi.mocked(CrmActivityRepository).record.mockResolvedValue(ok({} as never))
  vi.mocked(dispatchCrmWorkflowRecordEvent).mockResolvedValue(undefined)
})

describe('CrmTaskService follow-ups', () => {
  it('creates a follow-up linked to a lead and assigns it to the actor', async () => {
    taskRepo.create.mockResolvedValue(
      ok(
        createFakeCrmTask({
          kind: 'FOLLOW_UP',
          leadId: 'l1',
          dueDate,
          assigneeId: 'u1',
        }),
      ),
    )

    const dto = expectOk(
      await CrmTaskService.create('u1', 'ws1', {
        title: 'Retomar proposta',
        status: 'TODO',
        kind: 'FOLLOW_UP',
        leadId: 'l1',
        dueDate,
      }),
    )

    expect(dto.kind).toBe('FOLLOW_UP')
    expect(dto.leadId).toBe('l1')
    expect(taskRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        leadId: 'l1',
        kind: 'FOLLOW_UP',
        assigneeId: 'u1',
        dueDate,
      }),
    )
  })

  it('keeps an explicit assignee on a follow-up', async () => {
    taskRepo.create.mockResolvedValue(ok(createFakeCrmTask()))
    await CrmTaskService.create('u1', 'ws1', {
      title: 'x',
      status: 'TODO',
      kind: 'FOLLOW_UP',
      opportunityId: 'o1',
      dueDate,
      assigneeId: 'u2',
    })
    expect(taskRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ assigneeId: 'u2' }),
    )
  })

  it('refuses a follow-up without a due date', async () => {
    expectErr(
      await CrmTaskService.create('u1', 'ws1', {
        title: 'x',
        status: 'TODO',
        kind: 'FOLLOW_UP',
        leadId: 'l1',
      }),
      'VALIDATION_ERROR',
    )
    expect(taskRepo.create).not.toHaveBeenCalled()
  })

  it('refuses a follow-up linked to nothing', async () => {
    expectErr(
      await CrmTaskService.create('u1', 'ws1', {
        title: 'x',
        status: 'TODO',
        kind: 'FOLLOW_UP',
        dueDate,
      }),
      'VALIDATION_ERROR',
    )
  })

  it('does not assign plain tasks to the actor', async () => {
    taskRepo.create.mockResolvedValue(ok(createFakeCrmTask()))
    await CrmTaskService.create('u1', 'ws1', { title: 'x', status: 'TODO' })
    expect(taskRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({ assigneeId: undefined }),
    )
  })

  it('validates the merged state when an update turns a task into a follow-up', async () => {
    taskRepo.findById.mockResolvedValue(
      ok(createFakeCrmTask({ id: 't1', workspaceId: 'ws1', dueDate: null })),
    )
    expectErr(
      await CrmTaskService.update('u1', 'ws1', 't1', { kind: 'FOLLOW_UP' }),
      'VALIDATION_ERROR',
    )
    expect(taskRepo.update).not.toHaveBeenCalled()
  })
})
