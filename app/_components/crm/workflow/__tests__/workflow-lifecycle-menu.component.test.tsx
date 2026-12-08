import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { WorkflowLifecycleMenu } from '../workflow-lifecycle-menu'

const hooks = vi.hoisted(() => ({ mutateAsync: vi.fn() }))

vi.mock('@/src/hooks/use-crm-workflow', () => ({
  useCrmWorkflowLifecycle: () => ({
    mutateAsync: hooks.mutateAsync,
    isPending: false,
  }),
}))
vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn() },
}))

function open(status: 'ACTIVE' | 'PAUSED' | 'CANCELED', onShow = vi.fn()) {
  render(
    <WorkflowLifecycleMenu
      workspaceId='ws'
      workflow={{ id: 'wf-1', status, archivedAt: null }}
      onShowVersions={onShow}
    />,
  )
  fireEvent.click(
    screen.getByRole('button', { name: 'Mais ações da automação' }),
  )
}

describe('<WorkflowLifecycleMenu />', () => {
  beforeEach(() => {
    hooks.mutateAsync.mockReset()
    hooks.mutateAsync.mockResolvedValue({ id: 'wf-2' })
  })

  it('should pause an active automation keeping the runs in flight', async () => {
    open('ACTIVE')
    fireEvent.click(
      await screen.findByText('Pausar (as em andamento continuam)'),
    )
    await waitFor(() =>
      expect(hooks.mutateAsync).toHaveBeenCalledWith({
        workflowId: 'wf-1',
        action: 'pause',
        inFlight: 'KEEP',
      }),
    )
  })

  it('should offer resume only while paused', async () => {
    open('PAUSED')
    expect(await screen.findByText('Retomar')).toBeTruthy()
    expect(screen.queryByText('Pausar e segurar as em andamento')).toBeNull()
  })

  it('should ask for confirmation before canceling', async () => {
    open('ACTIVE')
    fireEvent.click(await screen.findByText('Cancelar automação'))
    expect(await screen.findByText('Cancelar esta automação?')).toBeTruthy()
    expect(hooks.mutateAsync).not.toHaveBeenCalled()
  })

  it('should hide cancel once canceled and open the versions', async () => {
    const onShow = vi.fn()
    open('CANCELED', onShow)
    expect(screen.queryByText('Cancelar automação')).toBeNull()
    fireEvent.click(await screen.findByText('Versões'))
    expect(onShow).toHaveBeenCalled()
  })
})
