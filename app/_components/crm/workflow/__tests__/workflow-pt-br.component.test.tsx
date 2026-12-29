import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { CrmWorkflowRunDTO } from '@/src/schemas/crm-workflow.schema'

import { WorkflowRunsDrawer } from '../workflow-runs-drawer'

const hooks = vi.hoisted(() => ({
  runs: [] as CrmWorkflowRunDTO[],
  detail: undefined as CrmWorkflowRunDTO | undefined,
  resume: vi.fn(),
  rerun: vi.fn(),
  lastFilters: undefined as unknown,
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('@/src/hooks/use-crm-workflow', () => ({
  useCrmWorkflowRuns: (_ws: string, _id: string | null, filters: unknown) => {
    hooks.lastFilters = filters
    return { data: hooks.runs, isLoading: false, refetch: vi.fn() }
  },
  useRerunCrmWorkflowRun: () => ({
    mutateAsync: hooks.rerun,
    isPending: false,
  }),
  useCrmWorkflowRun: () => ({ data: hooks.detail }),
  useResumeCrmWorkflowRun: () => ({
    mutateAsync: hooks.resume,
    isPending: false,
  }),
}))

function noop() {}

function run(overrides: Partial<CrmWorkflowRunDTO> = {}): CrmWorkflowRunDTO {
  return {
    id: 'run-1',
    workflowId: 'wf-1',
    versionId: 'v-1',
    version: 2,
    status: 'COMPLETED',
    triggerType: 'launch-manually',
    triggerEvent: null,
    entityType: null,
    entityId: null,
    entityLabel: null,
    held: false,
    rerunCount: 0,
    outcome: null,
    triggerPayload: {},
    waitingStepId: null,
    startedById: null,
    error: null,
    startedAt: null,
    finishedAt: null,
    createdAt: '2026-10-09T12:00:00.000Z',
    steps: [
      {
        id: 's1',
        runId: 'run-1',
        nodeId: 'd1',
        nodeType: 'delay',
        status: 'COMPLETED',
        input: null,
        output: null,
        error: null,
        attempts: 1,
        startedAt: null,
        finishedAt: null,
      },
      {
        id: 's2',
        runId: 'run-1',
        nodeId: 'm1',
        nodeType: 'send-email',
        status: 'SKIPPED',
        input: null,
        output: { skipped: true, reason: 'blocked' },
        error: null,
        attempts: 1,
        startedAt: null,
        finishedAt: null,
      },
    ],
    ...overrides,
  } as CrmWorkflowRunDTO
}

describe('<WorkflowRunsDrawer />', () => {
  it('should rerun a failed run and filter by status', async () => {
    hooks.rerun.mockResolvedValue(undefined)
    hooks.runs = [run({ id: 'run-9', status: 'FAILED', steps: [] })]
    render(
      <WorkflowRunsDrawer
        workspaceId='ws'
        workflowId='wf-1'
        open
        onOpenChange={noop}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Reexecutar' }))
    await waitFor(() =>
      expect(hooks.rerun).toHaveBeenCalledWith({
        workflowId: 'wf-1',
        runId: 'run-9',
      }),
    )

    fireEvent.change(screen.getByLabelText('Filtrar por situação'), {
      target: { value: 'FAILED' },
    })
    expect(hooks.lastFilters).toMatchObject({ status: 'FAILED' })
  })

  it('should not offer a rerun for a run that did not fail', () => {
    hooks.runs = [run({ status: 'COMPLETED', steps: [] })]
    render(
      <WorkflowRunsDrawer
        workspaceId='ws'
        workflowId='wf-1'
        open
        onOpenChange={noop}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Reexecutar' })).toBeNull()
  })
})
