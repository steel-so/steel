import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  CRM_WORKFLOW_SYSTEM_TRIGGER_TYPES,
  findTriggerEntry,
} from '@/src/lib/crm-workflow/triggers'
import {
  isSystemTriggerData,
  systemTriggerMeta,
  triggerDataOf,
  WorkflowSystemTriggerFields,
} from '../workflow-trigger-picker'

describe('isSystemTriggerData', () => {
  it('recognizes the automation triggers only', () => {
    expect(isSystemTriggerData({ type: 'goal-reached' } as never)).toBe(true)
    expect(
      isSystemTriggerData({ type: 'record-is-created', entity: 'lead' }),
    ).toBe(false)
  })
})

describe('triggerDataOf', () => {
  it.each(CRM_WORKFLOW_SYSTEM_TRIGGER_TYPES)(
    'gives %s a valid default and a label',
    (type) => {
      const entry = findTriggerEntry(type)
      expect(entry).toBeDefined()
      if (!entry) return
      expect(triggerDataOf(entry).type).toBe(type)
      expect(systemTriggerMeta(type)?.label).toBe(entry.label)
    },
  )
})

describe('<WorkflowSystemTriggerFields />', () => {
  it('edits the wait of the no-response trigger', () => {
    const onChange = vi.fn()
    const entry = findTriggerEntry('no-response')
    if (!entry) throw new Error('no-response missing from the registry')
    render(
      <WorkflowSystemTriggerFields
        data={triggerDataOf(entry)}
        onChange={onChange}
      />,
    )

    const waitField = entry.configFields.find((f) => f.kind === 'number')
    if (!waitField) throw new Error('no number field')
    fireEvent.change(screen.getByLabelText(waitField.label), {
      target: { value: '3' },
    })

    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: 'no-response', [waitField.name]: 3 }),
    )
  })

  it('edits daysBefore of the contract trigger', () => {
    const onChange = vi.fn()
    const entry = findTriggerEntry('contract-expiring')
    if (!entry) throw new Error('contract-expiring missing')
    render(
      <WorkflowSystemTriggerFields
        data={{ type: 'contract-expiring', daysBefore: 30 } as never}
        onChange={onChange}
      />,
    )

    const field = entry.configFields.find((f) => f.name === 'daysBefore')
    if (!field) throw new Error('no daysBefore field')
    fireEvent.change(screen.getByLabelText(field.label), {
      target: { value: '15' },
    })

    expect(onChange).toHaveBeenLastCalledWith({
      type: 'contract-expiring',
      daysBefore: 15,
    })
  })

  it('lists the payload paths the next steps can use', () => {
    const entry = findTriggerEntry('link-clicked')
    if (!entry) throw new Error('link-clicked missing')
    render(
      <WorkflowSystemTriggerFields
        data={triggerDataOf(entry)}
        onChange={vi.fn()}
      />,
    )

    expect(screen.getByText('Disponível nas etapas seguintes:')).toBeTruthy()
    for (const field of entry.payloadFields) {
      expect(screen.getByText(`{{${field.path}}}`)).toBeTruthy()
    }
  })

  it('renders nothing for an unknown trigger', () => {
    const { container } = render(
      <WorkflowSystemTriggerFields
        data={{ type: 'launch-manually', inputs: [] } as never}
        onChange={vi.fn()}
      />,
    )
    expect(container.firstChild).toBeNull()
  })
})
