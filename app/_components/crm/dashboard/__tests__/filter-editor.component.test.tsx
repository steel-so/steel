import '@/src/__tests__/helpers/dom-matchers'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { FilterEditor } from '@/app/_components/crm/dashboard/widget-panel'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/crm/dashboards',
}))

describe('<FilterEditor />', () => {
  it('shows the pt-BR label of an enum value instead of a text box', () => {
    render(
      <FilterEditor
        source='leads'
        filters={[{ field: 'closeResult', operator: 'equals', value: 'WON' }]}
        onChange={vi.fn()}
      />,
    )
    expect(
      screen.getByRole('combobox', { name: 'Valor do filtro' }),
    ).toHaveTextContent('Ganha')
    expect(screen.queryByPlaceholderText('Valor')).not.toBeInTheDocument()
  })

  it('keeps a free text box for fields without a known enum', () => {
    render(
      <FilterEditor
        source='leads'
        filters={[{ field: 'name', operator: 'contains', value: 'ac' }]}
        onChange={vi.fn()}
      />,
    )
    expect(screen.getByPlaceholderText('Valor')).toHaveValue('ac')
  })

  it('shows a hand-typed label as is', () => {
    render(
      <FilterEditor
        source='crm-contracts'
        filters={[{ field: 'isActive', operator: 'equals', value: 'sim' }]}
        onChange={vi.fn()}
      />,
    )
    expect(
      screen.getByRole('combobox', { name: 'Valor do filtro' }),
    ).toHaveTextContent('sim')
  })
})
