import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CrmRecordSheet } from '../crm-record-sheet'

function renderSheet(
  overrides: Partial<Parameters<typeof CrmRecordSheet>[0]> = {},
) {
  const props = {
    open: true,
    onOpenChange: vi.fn(),
    title: 'Detalhe do lead',
    fullHref: '/acme/crm/leads/l1',
    name: 'QA Lead Alfa',
    actions: [],
    facts: [],
    activities: [],
    notes: [],
    noteTotal: 0,
    ...overrides,
  }
  render(<CrmRecordSheet {...props} />)
  return props
}

describe('CrmRecordSheet', () => {
  it('deletes the record from the menu after confirming', async () => {
    const run = vi.fn(async () => true)
    renderSheet({
      deleteAction: { noun: { singular: 'lead', plural: 'leads' }, run },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Mais ações' }))
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Excluir lead' }),
    )
    const dialog = within(await screen.findByRole('alertdialog'))
    expect(dialog.getByText('Excluir lead?')).toBeTruthy()
    expect(run).not.toHaveBeenCalled()
    fireEvent.click(dialog.getByRole('button', { name: 'Excluir' }))
    await waitFor(() => expect(run).toHaveBeenCalledTimes(1))
  })
})
