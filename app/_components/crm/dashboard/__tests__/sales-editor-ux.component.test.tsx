import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DashboardScreens } from '@/app/_components/crm/dashboard/dashboard-screens'
import {
  defaultSalesConfig,
  SalesEditor,
} from '@/app/_components/crm/dashboard/sales/sales-editor'
import {
  salesKindMeta,
  widgetTypesForBasePath,
} from '@/app/_components/crm/dashboard/widget-meta'
import { pageOfWidget } from '@/app/_components/crm/dashboard/widget-title'
import { mockFetch } from '@/src/__tests__/component-utils'
import { clearDashboardLookupsCache } from '@/src/hooks/use-dashboard-lookups'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/crm/dashboards',
}))

beforeEach(() => {
  clearDashboardLookupsCache()
  push.mockClear()
})

describe('widget meta helpers', () => {
  it('offers the sales kit only on CRM dashboards', () => {
    expect(widgetTypesForBasePath('crm').map((m) => m.type)).toContain('SALES')
    expect(widgetTypesForBasePath('whatsapp').map((m) => m.type)).not.toContain(
      'SALES',
    )
    expect(
      widgetTypesForBasePath('servicedesk').map((m) => m.type),
    ).not.toContain('SALES')
  })

  it('has defaults for every kind and clamps orphan pages', () => {
    expect(defaultSalesConfig('ranking')).toEqual({
      kind: 'ranking',
      title: 'Ranking de vendedores',
      period: 'month',
      stalledDays: 14,
      limit: 6,
    })
    expect(defaultSalesConfig()).not.toHaveProperty('limit')
    expect(salesKindMeta('nope' as never).kind).toBe('goal')
    expect(pageOfWidget({ page: 5 }, 2)).toBe(1)
    expect(pageOfWidget({ page: -1 }, 2)).toBe(0)
  })
})

describe('<SalesEditor />', () => {
  it('switches the metric and keeps a hand-written title', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <SalesEditor
        config={defaultSalesConfig('goal')}
        onChange={onChange}
        workspaceId='ws1'
      />,
    )
    fireEvent.click(
      screen.getByRole('button', { name: /Ranking de vendedores/ }),
    )
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'ranking',
        title: 'Ranking de vendedores',
      }),
    )

    rerender(
      <SalesEditor
        config={{ ...defaultSalesConfig('goal'), title: 'Meta da Stratus' }}
        onChange={onChange}
        workspaceId='ws1'
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: /Placar do dia/ }))
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'scoreboard', title: 'Meta da Stratus' }),
    )
  })

  it('edits stalled days and rows within bounds, with pipelines to choose', async () => {
    mockFetch([
      {
        match: '/crm/dashboards/lookups',
        data: {
          pipelines: [{ id: 'p1', name: 'Parcerias' }],
          stages: [],
          users: [],
        },
      },
    ])
    const onChange = vi.fn()
    render(
      <SalesEditor
        config={{ ...defaultSalesConfig('stalled'), pipelineId: 'p1' }}
        onChange={onChange}
        workspaceId='ws1'
      />,
    )
    expect(await screen.findByText('Parcerias')).toBeTruthy()
    fireEvent.change(screen.getByDisplayValue('14'), {
      target: { value: '999' },
    })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ stalledDays: 365 }),
    )
    fireEvent.change(screen.getByDisplayValue('14'), { target: { value: '' } })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ stalledDays: 14 }),
    )
    fireEvent.change(screen.getByDisplayValue('4'), { target: { value: '0' } })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ limit: 1 }),
    )
    fireEvent.change(screen.getByDisplayValue('4'), { target: { value: 'x' } })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ limit: 4 }),
    )
    fireEvent.change(screen.getByPlaceholderText('Negócios parados'), {
      target: { value: 'Parados há muito' },
    })
    expect(onChange).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: 'Parados há muito' }),
    )
  })

  it('shows the period for goal-like metrics', () => {
    render(
      <SalesEditor
        config={defaultSalesConfig('goal')}
        onChange={vi.fn()}
        workspaceId='ws1'
      />,
    )
    expect(screen.getByLabelText('Período').textContent).toBe('Mês atual')
    expect(screen.queryByLabelText('Pipeline')).toBeNull()
  })
})

describe('<DashboardScreens />', () => {
  const settings = { pages: ['Metas', 'Funil'] }

  it('selects, adds and renames screens', () => {
    const onSelect = vi.fn()
    const onChange = vi.fn()
    render(
      <DashboardScreens
        settings={settings}
        current={0}
        counts={[4, 6]}
        onSelect={onSelect}
        onChange={onChange}
        onRemove={vi.fn()}
      />,
    )
    const tabs = screen.getAllByRole('tab')
    expect(tabs[0].getAttribute('aria-selected')).toBe('true')
    fireEvent.click(tabs[1])
    expect(onSelect).toHaveBeenCalledWith(1)

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar tela' }))
    expect(onChange).toHaveBeenCalledWith({
      pages: ['Metas', 'Funil', 'Tela 3'],
    })
    expect(onSelect).toHaveBeenLastCalledWith(2)
  })

  it('caps the screens at 3', () => {
    render(
      <DashboardScreens
        settings={{ pages: ['A', 'B', 'C'] }}
        current={2}
        counts={[1, 1, 1]}
        onSelect={vi.fn()}
        onChange={vi.fn()}
        onRemove={vi.fn()}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Adicionar tela' })).toBeNull()
  })

  it('renames and removes the current screen from the settings popover', async () => {
    const onChange = vi.fn()
    const onRemove = vi.fn()
    render(
      <DashboardScreens
        settings={settings}
        current={1}
        counts={[4, 6]}
        onSelect={vi.fn()}
        onChange={onChange}
        onRemove={onRemove}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Telas do painel' }))
    const name = await screen.findByLabelText('Nome da tela')
    fireEvent.change(name, { target: { value: 'Pipeline' } })
    fireEvent.keyDown(name, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith({
      pages: ['Metas', 'Pipeline'],
    })
    onChange.mockClear()
    fireEvent.blur(name)
    fireEvent.change(name, { target: { value: '  ' } })
    fireEvent.blur(name)
    expect(onChange).toHaveBeenCalledTimes(1)
    fireEvent.click(
      screen.getByRole('button', { name: /Remover esta tela e 6 widget/ }),
    )
    fireEvent.click(await screen.findByRole('button', { name: 'Remover tela' }))
    expect(onRemove).toHaveBeenCalledWith(1)
  })
})
