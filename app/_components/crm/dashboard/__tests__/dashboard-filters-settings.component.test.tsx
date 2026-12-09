import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DashboardFiltersSettings } from '@/app/_components/crm/dashboard/dashboard-filters-settings'
import {
  ChartConfigSchema,
  type CrmDashboardSettings,
  type DashboardFilter,
} from '@/src/schemas/crm-dashboard.schema'

const WIDGETS = [
  {
    type: 'CHART',
    config: ChartConfigSchema.parse({ chartType: 'vertical', source: 'leads' }),
  },
]

const filter = (key: string): DashboardFilter => ({
  kind: 'field',
  key,
  field: key,
  label: key,
})

function setup(settings: CrmDashboardSettings = { pages: ['Tela 1'] }) {
  const onChange = vi.fn()
  render(
    <DashboardFiltersSettings
      settings={settings}
      widgets={WIDGETS}
      onChange={onChange}
    />,
  )
  return onChange
}

describe('<DashboardFiltersSettings />', () => {
  it('starts empty', () => {
    setup()
    expect(screen.getByText('Nenhum filtro.')).toBeTruthy()
  })

  it('adds a ready-made filter keeping the screens', async () => {
    const user = userEvent.setup()
    const onChange = setup()
    await user.click(
      screen.getByRole('button', { name: 'Adicionar filtro Campanha' }),
    )
    expect(onChange).toHaveBeenCalledWith({
      pages: ['Tela 1'],
      filters: [
        {
          kind: 'field',
          key: 'campaign',
          field: 'campaign',
          label: 'Campanha',
        },
      ],
    })
  })

  it('adds the period filter', async () => {
    const user = userEvent.setup()
    const onChange = setup()
    await user.click(
      screen.getByRole('button', { name: 'Adicionar filtro Período' }),
    )
    expect(onChange).toHaveBeenCalledWith({
      pages: ['Tela 1'],
      filters: [{ kind: 'period', key: 'period', label: 'Período' }],
    })
  })

  it('does not offer a filter twice', () => {
    setup({
      pages: ['Tela 1'],
      filters: [
        {
          kind: 'field',
          key: 'campaign',
          field: 'campaign',
          label: 'Campanha',
        },
      ],
    })
    expect(
      (
        screen.getByRole('button', {
          name: 'Adicionar filtro Campanha',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
  })

  it('adds any field of the sources of the dashboard, with a custom label', async () => {
    const user = userEvent.setup()
    const onChange = setup()
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Campo do filtro' }),
      'score',
    )
    const label = screen.getByRole('textbox', { name: 'Nome do novo filtro' })
    await user.clear(label)
    await user.type(label, 'Pontuação')
    await user.click(screen.getByRole('button', { name: 'Adicionar campo' }))
    expect(onChange).toHaveBeenCalledWith({
      pages: ['Tela 1'],
      filters: [
        { kind: 'field', key: 'score', field: 'score', label: 'Pontuação' },
      ],
    })
  })

  it('only offers fields the widget sources have', () => {
    setup()
    const select = screen.getByRole('combobox', { name: 'Campo do filtro' })
    const values = [...select.querySelectorAll('option')].map((o) => o.value)
    expect(values).toContain('campaign')
    expect(values).not.toContain('subject')
    expect(values).not.toContain('createdAt')
  })

  it('removes a filter', async () => {
    const user = userEvent.setup()
    const onChange = setup({
      pages: ['Tela 1'],
      filters: [filter('source'), filter('campaign')],
    })
    await user.click(
      screen.getByRole('button', { name: 'Remover filtro source' }),
    )
    expect(onChange).toHaveBeenCalledWith({
      pages: ['Tela 1'],
      filters: [filter('campaign')],
    })
  })

  it('renames a filter when the field loses focus', async () => {
    const user = userEvent.setup()
    const onChange = setup({ pages: ['Tela 1'], filters: [filter('source')] })
    const input = screen.getByRole('textbox', {
      name: 'Nome do filtro source',
    })
    await user.clear(input)
    await user.type(input, 'Origem do lead')
    await user.tab()
    expect(onChange).toHaveBeenCalledWith({
      pages: ['Tela 1'],
      filters: [{ ...filter('source'), label: 'Origem do lead' }],
    })
  })

  it('stops at 6 filters', () => {
    setup({
      pages: ['Tela 1'],
      filters: ['a', 'b', 'c', 'd', 'e', 'f'].map(filter),
    })
    expect(
      (
        screen.getByRole('button', {
          name: 'Adicionar filtro Campanha',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
    expect(
      (
        screen.getByRole('combobox', {
          name: 'Campo do filtro',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
  })
})
