import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmWorkflow } from '@/src/__tests__/factories/crm-workflow.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-activity.repository')
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/src/repositories/crm-workflow.repository')
vi.mock('@/src/services/crm-workflow-runner')

import {
  CrmWorkflowRepository,
  CrmWorkflowRunRepository,
} from '@/src/repositories/crm-workflow.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { CrmWorkflowLifecycleService } from '../crm-workflow-lifecycle.service'

const workflowRepo = vi.mocked(CrmWorkflowRepository)
const runRepo = vi.mocked(CrmWorkflowRunRepository)
const memberships = vi.mocked(MembershipRepository)

function as(role: 'OWNER' | 'ADMIN' | 'MEMBER') {
  memberships.findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role })),
  )
}

function stored(status: 'DRAFT' | 'ACTIVE' | 'PAUSED' | 'CANCELED') {
  const workflow = createFakeCrmWorkflow({
    id: 'w1',
    workspaceId: 'ws1',
    status,
    activeVersionId: status === 'DRAFT' ? null : 'v1',
  })
  workflowRepo.findById.mockResolvedValue(ok(workflow))
  workflowRepo.update.mockImplementation(async (_id, data) =>
    ok({ ...workflow, ...data } as never),
  )
  return workflow
}

beforeEach(() => {
  vi.resetAllMocks()
  runRepo.listHeld.mockResolvedValue(ok([]) as never)
})

describe('CrmWorkflowLifecycleService', () => {
  describe('permissions', () => {
    it.each(['pause', 'resume', 'cancel'] as const)(
      'should refuse %s to a plain member',
      async (action) => {
        as('MEMBER')
        stored('ACTIVE')
        const result = await CrmWorkflowLifecycleService[action](
          'u1',
          'ws1',
          'w1',
        )
        expectErr(result, 'FORBIDDEN')
        expect(workflowRepo.update).not.toHaveBeenCalled()
      },
    )
  })

  describe('pause()', () => {
    it('should pause an active workflow with the chosen policy', async () => {
      as('ADMIN')
      stored('ACTIVE')
      const dto = expectOk(
        await CrmWorkflowLifecycleService.pause('u1', 'ws1', 'w1', {
          inFlight: 'HOLD',
        }),
      )
      expect(dto.status).toBe('PAUSED')
      expect(workflowRepo.update).toHaveBeenCalledWith(
        'w1',
        expect.objectContaining({ status: 'PAUSED', inFlightPolicy: 'HOLD' }),
      )
    })

    it('should reject pausing a draft', async () => {
      as('OWNER')
      stored('DRAFT')
      const result = await CrmWorkflowLifecycleService.pause('u1', 'ws1', 'w1')
      expect(result.ok).toBe(false)
    })
  })

  describe('resume()', () => {
    it('should reactivate a paused workflow', async () => {
      as('OWNER')
      stored('PAUSED')
      const dto = expectOk(
        await CrmWorkflowLifecycleService.resume('u1', 'ws1', 'w1'),
      )
      expect(dto.status).toBe('ACTIVE')
    })

    it('should reject resuming an active workflow', async () => {
      as('OWNER')
      stored('ACTIVE')
      expect(
        (await CrmWorkflowLifecycleService.resume('u1', 'ws1', 'w1')).ok,
      ).toBe(false)
    })
  })

  describe('cancel()', () => {
    it('should cancel the open runs and keep the history', async () => {
      as('OWNER')
      stored('ACTIVE')
      runRepo.cancelOpenRuns.mockResolvedValue(ok(3) as never)
      const dto = expectOk(
        await CrmWorkflowLifecycleService.cancel('u1', 'ws1', 'w1', {
          reason: 'Campanha encerrada',
        }),
      )
      expect(dto.status).toBe('CANCELED')
      expect(dto.canceledRuns).toBe(3)
      expect(runRepo.cancelOpenRuns).toHaveBeenCalledWith(
        'w1',
        'Campanha encerrada',
      )
    })

    it('should be irreversible', async () => {
      as('OWNER')
      stored('CANCELED')
      expect(
        (await CrmWorkflowLifecycleService.cancel('u1', 'ws1', 'w1')).ok,
      ).toBe(false)
      expect(
        (await CrmWorkflowLifecycleService.resume('u1', 'ws1', 'w1')).ok,
      ).toBe(false)
      expect(
        (await CrmWorkflowLifecycleService.pause('u1', 'ws1', 'w1')).ok,
      ).toBe(false)
    })
  })
})
