import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import type { CrmWorkflowNodeData } from '@/src/schemas/crm-workflow.schema'
import { WorkflowConfigPanel } from '../workflow-config-panel'

vi.mock('@/src/hooks/use-crm-members', () => ({
  useCrmMembers: () => ({ data: [] }),
}))

function noop() {}

function renderTriggerPanel(onUpdateTrigger: (data: unknown) => void) {
  return render(
    <Sheet open>
      <SheetContent>
        <WorkflowConfigPanel
          selectedId='trigger'
          trigger={{ id: 'trigger', position: { x: 0, y: 0 }, data: null }}
          node={null}
          onUpdateTrigger={onUpdateTrigger}
          onUpdateNode={noop}
          onDeleteNode={noop}
          onClose={noop}
        />
      </SheetContent>
    </Sheet>,
  )
}

function renderNodePanel(data: CrmWorkflowNodeData) {
  return render(
    <Sheet open>
      <SheetContent>
        <WorkflowConfigPanel
          workspaceId='ws-1'
          selectedId='n1'
          trigger={{ id: 'trigger', position: { x: 0, y: 0 }, data: null }}
          node={{ id: 'n1', position: { x: 0, y: 0 }, data }}
          onUpdateTrigger={noop}
          onUpdateNode={noop}
          onDeleteNode={noop}
          onClose={noop}
        />
      </SheetContent>
    </Sheet>,
  )
}

describe('<WorkflowConfigPanel /> guidance', () => {
  it('configures an empty trigger from the panel itself', () => {
    const onUpdateTrigger = vi.fn()
    renderTriggerPanel(onUpdateTrigger)

    expect(screen.queryByText(/Adicionar etapa/)).toBeNull()
    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: 'launch-manually' },
    })

    expect(onUpdateTrigger).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'launch-manually' }),
    )
  })

  it('flags a task without a title while the step is edited', () => {
    renderNodePanel({
      type: 'create-task',
      title: '',
      kind: 'TASK',
      dueIn: 1,
      dueUnit: 'days',
    } as CrmWorkflowNodeData)

    expect(screen.getByRole('alert').textContent).toContain(
      'Informe o título da tarefa.',
    )
  })

  it('shows no alert once the task has a title', () => {
    renderNodePanel({
      type: 'create-task',
      title: 'Ligar',
      kind: 'TASK',
      dueIn: 1,
      dueUnit: 'days',
    } as CrmWorkflowNodeData)

    expect(screen.queryByRole('alert')).toBeNull()
  })
})
