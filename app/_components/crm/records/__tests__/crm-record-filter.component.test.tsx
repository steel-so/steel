import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { RecordFilter } from '@/app/_components/crm/records/crm-record-list'

const MANY = Array.from({ length: 30 }, (_, index) => ({
  value: `c${index}`,
  label: `Empresa ${String(index).padStart(2, '0')}`,
}))

describe('RecordFilter', () => {
  it('keeps every option from shrinking inside the scrolling list', () => {
    render(
      <RecordFilter
        label='Empresa'
        value=''
        options={MANY}
        onChange={vi.fn()}
      />,
    )

    const option = screen.getByRole('button', { name: 'Empresa 07' })
    expect(option.className).toContain('shrink-0')
    expect(option.parentElement?.className).toContain('overflow-y-auto')
    expect(screen.getAllByRole('button')).toHaveLength(31)
  })

  it('offers a search inside long lists and narrows the options', () => {
    const onChange = vi.fn()
    render(
      <RecordFilter
        label='Empresa'
        value=''
        options={MANY}
        onChange={onChange}
      />,
    )

    fireEvent.change(screen.getByLabelText('Buscar em Empresa'), {
      target: { value: 'empresa 2' },
    })

    expect(screen.queryByRole('button', { name: 'Empresa 07' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Empresa 21' }))
    expect(onChange).toHaveBeenCalledWith('c21')
  })

  it('says so when the search matches nothing', () => {
    render(
      <RecordFilter
        label='Empresa'
        value=''
        options={MANY}
        onChange={vi.fn()}
      />,
    )

    fireEvent.change(screen.getByLabelText('Buscar em Empresa'), {
      target: { value: 'zzz' },
    })

    expect(screen.getByText('Nenhum resultado')).toBeTruthy()
  })

  it('skips the search on short lists', () => {
    render(
      <RecordFilter
        label='Estágio'
        value=''
        options={MANY.slice(0, 3)}
        onChange={vi.fn()}
      />,
    )

    expect(screen.queryByLabelText('Buscar em Estágio')).toBeNull()
    expect(screen.getByRole('button', { name: 'Todos' })).toBeTruthy()
  })
})
