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
  it('shows the body preview for notes without a title', () => {
    renderSheet({
      notes: [
        {
          id: 'n1',
          title: null,
          preview: 'Pediu proposta',
          createdAt: '2026-12-01T12:00:00Z',
        },
        { id: 'n2', title: null, createdAt: '2026-12-01T12:00:00Z' },
        {
          id: 'n3',
          title: 'Ligação',
          preview: 'ignorado',
          createdAt: '2026-12-01T12:00:00Z',
        },
      ],
      noteTotal: 3,
    })
    expect(screen.getByText('Pediu proposta')).toBeTruthy()
    expect(screen.getByText('Sem título')).toBeTruthy()
    expect(screen.getByText('Ligação')).toBeTruthy()
    expect(screen.queryByText('ignorado')).toBeNull()
  })

  it('shows the bar value as text of its own, not as a percentage, with a hint', () => {
    renderSheet({
      progress: {
        label: 'Temperatura: frio',
        value: 100,
        valueLabel: '1665 pontos acumulados',
        hint: 'Sem teto',
      },
    })
    expect(screen.getByText('1665 pontos acumulados')).toBeTruthy()
    expect(screen.queryByText('100%')).toBeNull()
    const info = screen.getByRole('button', { name: 'Sem teto' })
    info.focus()
    expect(document.activeElement).toBe(info)
  })

  it('keeps the percentage when the bar has no value label', () => {
    renderSheet({ progress: { label: 'Progresso', value: 40 } })
    expect(screen.getByText('40%')).toBeTruthy()
  })

  it('has no menu without a delete action', () => {
    renderSheet()
    expect(screen.queryByRole('button', { name: 'Mais ações' })).toBeNull()
  })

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
