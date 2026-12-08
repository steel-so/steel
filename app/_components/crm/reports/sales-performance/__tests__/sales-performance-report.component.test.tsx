import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import type { CrmSalesPerformanceDTO } from '@/types/crm-report-sales'
import { formatDuration, formatReportValue } from '../format'
import { SalesPerformanceReport } from '../sales-performance-report'
import { sortRows } from '../sortable-report-table'

vi.mock('@/app/_components/crm/section/crm-bar-chart', () => ({
  CrmBarChart: ({ data }: { data: { label: string; value: number }[] }) => (
    <ul data-testid='bars'>
      {data.map((item) => (
        <li key={item.label}>{`${item.label}=${item.value}`}</li>
      ))}
    </ul>
  ),
}))

const WS = 'ws_1'
const REPORT = '/crm/reports/sales-performance'

const kpi = (
  key: string,
  label: string,
  value: number | null,
  format: 'int' | 'percent' | 'currency' | 'duration',
) => ({ key, label, value, format, hint: `Definição de ${label}` })

function individualRow(
  rank: number,
  name: string,
  extra: Record<string, unknown>,
) {
  return {
    rank,
    userId: `u-${name}`,
    name,
    leadsWorked: 0,
    contacts: 0,
    meetings: 0,
    proposals: 0,
    sales: 0,
    revenue: 0,
    ticket: null,
    responseTime: null,
    goalAttainment: null,
    ...extra,
  }
}

function report(
  overrides: Partial<CrmSalesPerformanceDTO> = {},
): CrmSalesPerformanceDTO {
  const individualColumns = [
    { key: 'rank', label: '#', format: 'int' as const },
    { key: 'name', label: 'Vendedor', format: 'text' as const },
    { key: 'contacts', label: 'Contatos', format: 'int' as const },
    { key: 'revenue', label: 'Receita', format: 'currency' as const },
    { key: 'ticket', label: 'Ticket médio', format: 'currency' as const },
    { key: 'responseTime', label: 'Resposta média', format: 'duration' as const },
    { key: 'goalAttainment', label: 'Metas', format: 'percent' as const },
  ]
  const rows = [
    individualRow(1, 'Bruno', {
      contacts: 1,
      revenue: 2400,
      ticket: 2400,
      responseTime: 300,
      goalAttainment: 50,
    }),
    individualRow(2, 'Ana', {
      contacts: 5,
      revenue: 1600,
      ticket: 800,
      responseTime: 60,
      goalAttainment: 100,
    }),
    individualRow(3, 'Carla', {}),
  ]
  return {
    id: 'sales-performance',
    title: 'Desempenho comercial',
    generatedAt: '2026-12-20T15:00:00.000Z',
    filters: {},
    kpis: [
      kpi('leadResponseTime', 'Tempo de resposta do lead', 260, 'duration'),
      kpi('leadResponseTimeMedian', 'Tempo de resposta do lead (mediana)', 120, 'duration'),
      kpi('userFirstResponse', 'Primeira resposta do usuário', null, 'duration'),
      kpi('userFirstResponseMedian', 'Primeira resposta do usuário (mediana)', null, 'duration'),
      kpi('totalRevenue', 'Receita total', 4000, 'currency'),
      kpi('averageTicket', 'Ticket médio', 1333.33, 'currency'),
      kpi('conversionRate', 'Conversão geral', 33.3, 'percent'),
      kpi('goalAttainment', 'Cumprimento de metas', null, 'percent'),
    ],
    columns: individualColumns,
    rows,
    series: [
      {
        key: 'revenueTrend',
        label: 'Receita por mês',
        format: 'currency',
        points: [{ label: '12/2026', value: 4000 }],
      },
      {
        key: 'cycleTrend',
        label: 'Ciclo de venda por mês',
        format: 'duration',
        points: [{ label: '12/2026', value: 1080000 }],
      },
    ],
    tables: {
      individual: { columns: individualColumns, rows },
      team: {
        columns: [
          { key: 'rank', label: '#', format: 'int' },
          { key: 'name', label: 'Equipe', format: 'text' },
          { key: 'revenue', label: 'Receita', format: 'currency' },
        ],
        rows: [{ rank: 1, teamId: 't1', name: 'Inside Sales', revenue: 4000 }],
      },
      funnel: {
        columns: [
          { key: 'label', label: 'Etapa', format: 'text' },
          { key: 'reached', label: 'Leads que chegaram', format: 'int' },
          { key: 'conversion', label: 'Conversão para a próxima', format: 'percent' },
        ],
        rows: [
          { stage: 'RECEIVED', label: 'Lead recebido', reached: 10, conversion: 60 },
          { stage: 'QUALIFIED', label: 'Lead qualificado', reached: 6, conversion: 50 },
          { stage: 'LOST', label: 'Venda perdida', reached: 2, conversion: null },
        ],
      },
    },
    scope: { isManager: true, seesEveryone: true, seesTeams: true },
    truncated: [],
    ...overrides,
  }
}

function setup(data: CrmSalesPerformanceDTO = report()) {
  const spy = mockFetch([
    { match: REPORT, data },
    { match: '/crm/goals/teams', data: [{ id: 't1', name: 'Inside Sales' }] },
    {
      match: '/crm/members',
      data: [
        { id: 'u-Ana', name: 'Ana' },
        { id: 'u-Bruno', name: 'Bruno' },
      ],
    },
  ])
  renderWithQuery(<SalesPerformanceReport workspaceId={WS} slug='acme' />)
  return spy
}

const bodyRows = (table: HTMLElement) =>
  within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell')[1]?.textContent)

const reportCalls = (spy: ReturnType<typeof mockFetch>) =>
  spy.mock.calls
    .map(([input]) => decodeURIComponent(String(input)))
    .filter((url) => url.includes(REPORT))

describe('<SalesPerformanceReport />', () => {
  it('shows the KPI cards with the median beside and "Sem dados" where there is none', async () => {
    setup()
    await screen.findByText('Receita total')

    const lead = document.querySelector('[data-kpi="leadResponseTime"]')
    expect(lead?.textContent).toContain('4 min 20 s')
    expect(lead?.textContent).toContain('Mediana: 2 min')
    expect(lead?.getAttribute('title')).toBe('Definição de Tempo de resposta do lead')

    const first = document.querySelector('[data-kpi="userFirstResponse"]')
    expect(first?.textContent).toContain('Sem dados')
    expect(
      document.querySelector('[data-kpi="goalAttainment"]')?.textContent,
    ).toContain('Sem dados')

    expect(document.querySelector('[data-kpi="totalRevenue"]')?.textContent).toMatch(
      /4\.000,00/,
    )
    expect(
      document.querySelector('[data-kpi="conversionRate"]')?.textContent,
    ).toContain('33,3%')
  })

  it('draws the funnel with the step conversion and links each stage to the lead list', async () => {
    setup()
    const funnel = await screen.findByRole('list', {
      name: 'Funil de conversão por etapa',
    })

    const received = within(funnel).getByText('Lead recebido')
    expect(received.closest('li')?.textContent).toContain('10 leads')
    expect(received.closest('li')?.textContent).toContain('60% avançam')
    expect(received.getAttribute('href')).toMatch(
      /^\/acme\/crm\/leads\?stage=RECEIVED&from=\d{4}-\d{2}-01&to=\d{4}-\d{2}-\d{2}$/,
    )
    expect(
      within(funnel).getByText('Venda perdida').closest('li')?.textContent,
    ).not.toContain('avançam')
  })

  it('charts revenue by month and the cycle in days', async () => {
    setup()
    await screen.findByText('Receita total')

    const bars = (await screen.findAllByTestId('bars')).map((node) => node.textContent)
    expect(bars).toEqual(['12/2026=4000', '12/2026=12.5'])
  })

  it('lists the individual table by rank and links each name to the lead list', async () => {
    setup()
    const table = await screen.findByRole('table', { name: 'Desempenho individual' })

    expect(bodyRows(table)).toEqual(['Bruno', 'Ana', 'Carla'])
    expect(within(table).getByRole('link', { name: 'Ana' }).getAttribute('href')).toMatch(
      /^\/acme\/crm\/leads\?ownerId=u-Ana&from=/,
    )
    const carla = within(table).getByText('Carla').closest('tr')
    expect(carla?.textContent).toContain('Sem dados')
  })

  it('sorts the individual table by a column, flips the direction and keeps empties last', async () => {
    setup()
    const table = await screen.findByRole('table', { name: 'Desempenho individual' })

    fireEvent.click(within(table).getByRole('button', { name: 'Contatos' }))
    expect(bodyRows(table)).toEqual(['Ana', 'Bruno', 'Carla'])
    expect(
      within(table).getByRole('columnheader', { name: 'Contatos' }).getAttribute('aria-sort'),
    ).toBe('descending')

    fireEvent.click(within(table).getByRole('button', { name: 'Contatos' }))
    expect(bodyRows(table)).toEqual(['Carla', 'Bruno', 'Ana'])

    fireEvent.click(within(table).getByRole('button', { name: 'Ticket médio' }))
    expect(bodyRows(table)).toEqual(['Bruno', 'Ana', 'Carla'])
    fireEvent.click(within(table).getByRole('button', { name: 'Ticket médio' }))
    expect(bodyRows(table)).toEqual(['Ana', 'Bruno', 'Carla'])

    fireEvent.click(within(table).getByRole('button', { name: 'Vendedor' }))
    expect(bodyRows(table)).toEqual(['Ana', 'Bruno', 'Carla'])
    fireEvent.click(within(table).getByRole('button', { name: 'Vendedor' }))
    expect(bodyRows(table)).toEqual(['Carla', 'Bruno', 'Ana'])
  })

  it('toggles between the individual and the team table', async () => {
    setup()
    await screen.findByRole('table', { name: 'Desempenho individual' })

    fireEvent.click(screen.getByRole('tab', { name: 'Por equipe' }))

    const team = await screen.findByRole('table', { name: 'Desempenho por equipe' })
    expect(within(team).getByText('Inside Sales')).toBeTruthy()
    expect(screen.queryByRole('table', { name: 'Desempenho individual' })).toBeNull()
  })

  it('refetches with the chosen filters', async () => {
    const spy = setup()
    await screen.findByText('Receita total')
    await waitFor(() => {
      expect(screen.getByLabelText('Vendedor')).toBeTruthy()
      expect(screen.getByLabelText('Equipe')).toBeTruthy()
    })

    fireEvent.change(screen.getByLabelText('Origem'), {
      target: { value: 'Indicação' },
    })
    fireEvent.change(screen.getByLabelText('Equipe'), { target: { value: 't1' } })
    fireEvent.change(screen.getByLabelText('Temperatura'), {
      target: { value: 'HOT' },
    })
    fireEvent.change(screen.getByLabelText('Etapa atual'), {
      target: { value: 'PROPOSAL_SENT' },
    })
    fireEvent.change(screen.getByLabelText('De'), {
      target: { value: '2026-11-01' },
    })

    await waitFor(() => {
      const last = reportCalls(spy).at(-1) ?? ''
      expect(last).toContain('from=2026-11-01')
      expect(last).toContain('origins=Indicação')
      expect(last).toContain('teamIds=t1')
      expect(last).toContain('temperatures=HOT')
      expect(last).toContain('stages=PROPOSAL_SENT')
    })
  })

  it('hides the team and seller filters and the team toggle from a member who only sees their own row', async () => {
    setup(
      report({
        scope: { isManager: false, seesEveryone: false, seesTeams: false },
        tables: {
          ...report().tables,
          individual: {
            ...report().tables.individual,
            rows: [report().tables.individual.rows[1]],
          },
          team: { columns: [], rows: [] },
        },
      }),
    )

    const table = await screen.findByRole('table', { name: 'Desempenho individual' })
    expect(bodyRows(table)).toEqual(['Ana'])
    expect(screen.queryByLabelText('Vendedor')).toBeNull()
    expect(screen.queryByLabelText('Equipe')).toBeNull()
    expect(screen.queryByRole('tab', { name: 'Por equipe' })).toBeNull()
    expect(screen.getByText(/Você vê apenas os seus próprios números/)).toBeTruthy()
  })

  it('warns when a dataset hit its cap', async () => {
    setup(report({ truncated: ['leads', 'messages'] }))

    const alert = await screen.findByText('Resultado parcial')
    expect(alert.closest('[role="alert"]')?.textContent).toContain(
      'leads captados, mensagens',
    )
  })

  it('shows the error when the report fails to load', async () => {
    mockFetch([
      { match: REPORT, status: 403, error: 'Sem permissão para os relatórios' },
      { match: '/crm/goals/teams', data: [] },
      { match: '/crm/members', data: [] },
    ])
    renderWithQuery(<SalesPerformanceReport workspaceId={WS} slug='acme' />)

    expect(await screen.findByText('Não foi possível carregar o relatório')).toBeTruthy()
  })

  it('says so when there are no leads to build the funnel from', async () => {
    setup(
      report({
        tables: {
          ...report().tables,
          funnel: { ...report().tables.funnel, rows: [{ stage: 'RECEIVED', label: 'Lead recebido', reached: 0 }] },
        },
      }),
    )

    expect((await screen.findAllByText('Nenhum lead captado no período.')).length).toBeGreaterThan(0)
  })
})

describe('report formatting', () => {
  it('should show the two largest units of a duration', () => {
    expect(formatDuration(0)).toBe('0 s')
    expect(formatDuration(45)).toBe('45 s')
    expect(formatDuration(90)).toBe('1 min 30 s')
    expect(formatDuration(7200)).toBe('2 h')
    expect(formatDuration(93784)).toBe('1 d 2 h')
  })

  it('should format each kind of value and say "Sem dados" for the empty ones', () => {
    expect(formatReportValue(null, 'int')).toBe('Sem dados')
    expect(formatReportValue(undefined, 'currency')).toBe('Sem dados')
    expect(formatReportValue(Number.NaN, 'percent')).toBe('Sem dados')
    expect(formatReportValue(1234, 'int')).toBe('1.234')
    expect(formatReportValue(12.34, 'percent')).toBe('12,3%')
    expect(formatReportValue(0, 'currency')).toMatch(/0,00/)
    expect(formatReportValue('Ana', 'text')).toBe('Ana')
  })

  it('should sort with empty values last in both directions', () => {
    const rows = [{ v: 2 }, { v: null }, { v: 5 }]

    expect(sortRows(rows, { key: 'v', direction: 'asc' }).map((r) => r.v)).toEqual([2, 5, null])
    expect(sortRows(rows, { key: 'v', direction: 'desc' }).map((r) => r.v)).toEqual([5, 2, null])
  })
})
