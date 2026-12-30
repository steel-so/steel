import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmTask } from '@/src/__tests__/factories/crm-task.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'

vi.mock('@/src/services/crm-linked-records', () => ({
  assertLinkedRecords: vi.fn(async () => ({ ok: true, value: true })),
}))
vi.mock('@/src/services/crm-notifications')
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-task.repository')
vi.mock('@/src/repositories/crm-activity.repository')
vi.mock('@/src/services/crm-workflow-dispatcher')
vi.mock('@/src/services/crm-lead-funnel-trigger', () => ({
  CrmLeadFunnelTrigger: { fire: vi.fn().mockResolvedValue(undefined) },
}))
vi.mock('@/lib/axiom/audit')

import { CrmActivityRepository } from '@/src/repositories/crm-activity.repository'
import { CrmTaskRepository } from '@/src/repositories/crm-task.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { CrmLeadFunnelTrigger } from '../crm-lead-funnel-trigger'
import { CrmTaskService } from '../crm-task.service'
import { dispatchCrmWorkflowRecordEvent } from '../crm-workflow-dispatcher'

const tasks = vi.mocked(CrmTaskRepository)
const fire = vi.mocked(CrmLeadFunnelTrigger.fire)

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(MembershipRepository.findByUserAndWorkspace).mockResolvedValue(
    ok(createFakeMembership({ role: 'MEMBER' })),
  )
  vi.mocked(WorkspaceModuleAccessRepository.isEnabled).mockResolvedValue(
    ok(true),
  )
  vi.mocked(CrmActivityRepository.record).mockResolvedValue(ok({} as never))
  vi.mocked(dispatchCrmWorkflowRecordEvent).mockResolvedValue(undefined)
  fire.mockResolvedValue(undefined)
})

describe('CrmTaskService funnel events', () => {
  it('fires DEMO_SCHEDULED for a new demo task', async () => {
    tasks.create.mockResolvedValue(
      ok(
        createFakeCrmTask({
          id: 't1',
          title: 'Demo com a Acme',
          status: 'TODO',
          opportunityId: 'o1',
          personId: 'p1',
        }),
      ),
    )

    expectOk(
      await CrmTaskService.create('u1', 'ws1', {
        title: 'Demo com a Acme',
        status: 'TODO',
        opportunityId: 'o1',
        personId: 'p1',
      }),
    )

    expect(fire).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws1',
        opportunityId: 'o1',
        personId: 'p1',
      }),
      'DEMO_SCHEDULED',
      'task',
      't1',
    )
  })

  it('does not fire for an ordinary task', async () => {
    tasks.create.mockResolvedValue(
      ok(createFakeCrmTask({ id: 't2', title: 'Ligar para o cliente' })),
    )

    expectOk(
      await CrmTaskService.create('u1', 'ws1', {
        title: 'Ligar para o cliente',
        status: 'TODO',
      }),
    )

    expect(fire).not.toHaveBeenCalled()
  })

  it('fires DEMO_DONE once when a demo task becomes DONE', async () => {
    tasks.findById.mockResolvedValue(
      ok(createFakeCrmTask({ id: 't1', title: 'Demo', status: 'IN_PROGRESS' })),
    )
    tasks.update.mockResolvedValue(
      ok(
        createFakeCrmTask({
          id: 't1',
          title: 'Demo',
          status: 'DONE',
          opportunityId: 'o1',
        }),
      ),
    )

    expectOk(await CrmTaskService.update('u1', 'ws1', 't1', { status: 'DONE' }))

    expect(fire).toHaveBeenCalledWith(
      expect.objectContaining({ workspaceId: 'ws1', opportunityId: 'o1' }),
      'DEMO_DONE',
      'task',
      't1',
    )
  })

  it('does not fire again when an already DONE demo task is edited', async () => {
    tasks.findById.mockResolvedValue(
      ok(createFakeCrmTask({ id: 't1', title: 'Demo', status: 'DONE' })),
    )
    tasks.update.mockResolvedValue(
      ok(createFakeCrmTask({ id: 't1', title: 'Demo', status: 'DONE' })),
    )

    expectOk(await CrmTaskService.update('u1', 'ws1', 't1', { body: 'nota' }))

    expect(fire).not.toHaveBeenCalled()
  })
})
