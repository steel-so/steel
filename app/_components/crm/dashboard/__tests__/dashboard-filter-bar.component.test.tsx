import '@/src/__tests__/helpers/dom-matchers'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DashboardFilterBar,
  useDashboardFilterValues,
} from '@/app/_components/crm/dashboard/dashboard-filter-bar'
import type { DashboardFilter } from '@/src/schemas/crm-dashboard.schema'

const nav = vi.hoisted(() => ({
  replace: vi.fn(),
  search: '',
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  usePathname: () => '/acme/crm/dashboards/d1',
  useSearchParams: () => new URLSearchParams(nav.search),
}))

const FILTERS: DashboardFilter[] = [
  { kind: 'period', key: 'period', label: 'Período' },
  { kind: 'field', key: 'campaign', field: 'campaign', label: 'Campanha' },
]
const OPTIONS = {
  campaign: [
    { value: 'Black Friday', label: 'Black Friday' },
    { value: 'Verão', label: 'Verão' },
  ],
}

function Harness({ filters = FILTERS }: { filters?: DashboardFilter[] }) {
  const { values, setValue, clear } = useDashboardFilterValues(filters)
  return (
    <DashboardFilterBar
      filters={filters}
      values={values}
      options={OPTIONS}
      onChange={setValue}
      onClear={clear}
    />
  )
}

beforeEach(() => {
  nav.replace.mockReset()
  nav.search = ''
})

describe('<DashboardFilterBar />', () => {
  it('renders one labelled control per filter', () => {
    render(<Harness />)
    expect(
      screen.getByRole('group', { name: 'Filtros do painel' }),
    ).toBeTruthy()
    const period = screen.getByRole('combobox', { name: 'Período' })
    expect(
      [...period.querySelectorAll('option')].map((o) => o.textContent),
    ).toEqual([
      'Todo o histórico',
      'Hoje',
      '7 dias',
      '30 dias',
      'Este mês',
      'Este ano',
    ])
    const campaign = screen.getByRole('combobox', { name: 'Campanha' })
    expect(
      [...campaign.querySelectorAll('option')].map((o) => o.textContent),
    ).toEqual(['Todos', 'Black Friday', 'Verão'])
  })

  it('renders nothing without filters', () => {
    const { container } = render(<Harness filters={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('puts the chosen value in the URL', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Campanha' }),
      'Verão',
    )
    expect(nav.replace).toHaveBeenCalledWith(
      '/acme/crm/dashboards/d1?f_campaign=Ver%C3%A3o',
      { scroll: false },
    )
  })

  it('keeps the other query parameters when one filter changes', async () => {
    nav.search = 'tab=1&f_period=7d'
    const user = userEvent.setup()
    render(<Harness />)
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Período' }),
      '30d',
    )
    expect(nav.replace).toHaveBeenCalledWith(
      '/acme/crm/dashboards/d1?tab=1&f_period=30d',
      { scroll: false },
    )
  })

  it('reads the values from a shared link, even one not in the options', () => {
    nav.search = 'f_period=month&f_campaign=Natal'
    render(<Harness />)
    expect(screen.getByRole('combobox', { name: 'Período' })).toHaveValue(
      'month',
    )
    expect(screen.getByRole('combobox', { name: 'Campanha' })).toHaveValue(
      'Natal',
    )
  })

  it('clears every filter but keeps the other parameters', async () => {
    nav.search = 'tab=1&f_period=7d&f_campaign=Verão'
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(nav.replace).toHaveBeenCalledWith('/acme/crm/dashboards/d1?tab=1', {
      scroll: false,
    })
  })

  it('shows the clear button only while a filter is active', () => {
    render(<Harness />)
    expect(
      screen.queryByRole('button', { name: 'Limpar filtros' }),
    ).not.toBeInTheDocument()
  })

  it('goes back to the bare path when the last filter is cleared', async () => {
    nav.search = 'f_campaign=Verão'
    const user = userEvent.setup()
    render(<Harness />)
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Campanha' }),
      'Todos',
    )
    expect(nav.replace).toHaveBeenCalledWith('/acme/crm/dashboards/d1', {
      scroll: false,
    })
  })
})
