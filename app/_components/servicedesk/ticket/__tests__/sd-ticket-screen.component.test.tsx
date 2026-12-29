import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ShortcutsProvider } from '@/app/_components/shortcuts/shortcuts-provider'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import type { SdConfigBootstrapDTO, SdPhaseDTO } from '@/types/sd-config'
import type { SdTicketDTO } from '@/types/sd-ticket'
import { SD_COMPOSER_INPUT_ID } from '../history/sd-message-composer'
import { SdSlaIndicator } from '../sd-ticket-badges'
import { SdTicketScreen } from '../sd-ticket-screen'
import { SdTicketSidebar } from '../sd-ticket-sidebar'
import {
  SD_TICKET_TABS,
  sdSplitTicketTabs,
  sdTicketTabsFor,
} from '../ticket-tabs'
import { SD_DESKTOP_QUERY } from '../use-sd-is-desktop'
import {
  AGENTS,
  agentMe,
  stubEventSource,
  TAB_URL,
  ticketDTO,
  WS,
} from './sd-ticket-tab-fixtures'

const replace = vi.fn()
let search = new URLSearchParams()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace }),
  usePathname: () => '/acme/servicedesk/tickets/1',
  useSearchParams: () => search,
}))

function phase(overrides: Partial<SdPhaseDTO>): SdPhaseDTO {
  return {
    id: 'p1',
    ticketType: 'INCIDENT',
    name: 'Em andamento',
    description: null,
    color: null,
    category: 'IN_PROGRESS',
    completionPercent: 50,
    position: 1,
    isInitial: false,
    pausesSla: false,
    requiresApproval: false,
    requiredFields: [],
    wipLimit: 0,
    active: true,
    createdAt: '2026-09-21T12:00:00.000Z',
    updatedAt: '2026-09-21T12:00:00.000Z',
    ...overrides,
  }
}

const CONFIG = {
  me: agentMe,
  settings: { aiEnabled: false },
  departments: [],
  categories: [],
  classifications: [],
  impacts: [],
  urgencies: [],
  priorities: [],
  severities: [],
  priorityMatrix: [],
  phases: [
    {
      ticketType: 'INCIDENT',
      phases: [
        phase({ id: 'p0', name: 'Novo', category: 'NEW', position: 0 }),
        phase({}),
      ],
      transitions: [],
    },
  ],
  customFields: [],
  templates: [],
  cannedResponses: [],
  slaPolicies: [],
} as unknown as SdConfigBootstrapDTO

function ticket(overrides: Partial<SdTicketDTO> = {}): SdTicketDTO {
  return ticketDTO({
    description: '<p>Link cai a cada 20 minutos.</p>',
    priority: { id: 'pr1', name: 'Alta', color: '#ef4444', level: 2 },
    assignee: { id: 'u-agent', name: 'Ana Agente', email: 'a@x', image: null },
    sla: {
      firstResponse: {
        dueAt: '2026-09-21T13:00:00.000Z',
        remainingMinutes: 0,
        percentUsed: 100,
        state: 'met',
      },
      resolution: {
        dueAt: '2999-01-01T00:00:00.000Z',
        remainingMinutes: 600,
        percentUsed: 10,
        state: 'ok',
      },
    },
    ...overrides,
  } as Partial<SdTicketDTO>)
}

function routes(
  data: SdTicketDTO = ticket(),
  extra: Parameters<typeof mockFetch>[0] = [],
) {
  return mockFetch([
    ...extra,
    { match: '/servicedesk/tickets/INC-000001', data },
    { match: `${TAB_URL}/messages?`, data: { items: [], nextBefore: null } },
    {
      match: `${TAB_URL}/tasks`,
      data: {
        items: [],
        progress: { done: 1, total: 3, percent: 33 },
      },
    },
    {
      match: `${TAB_URL}/approvals`,
      data: [{ id: 'ap1', status: 'PENDING' }],
    },
    {
      match: `${TAB_URL}/costs`,
      data: {
        items: [{ id: 'c1' }],
        summary: { total: '128.20', billable: '0', nonBillable: '0' },
      },
    },
    {
      match: `${TAB_URL}/time-entries`,
      data: {
        items: [],
        summary: { totalMinutes: 90 },
        running: null,
        contract: null,
      },
    },
    { match: `${TAB_URL}/kb-links`, data: [{ id: 'k1' }] },
    {
      match: `${TAB_URL}/followers`,
      data: { following: false, items: [] },
    },
    { match: /\/servicedesk\/config($|\?)/, data: CONFIG },
    { match: /\/servicedesk\/me($|\?)/, data: agentMe },
    { match: '/servicedesk/agents', data: AGENTS },
    { method: 'PATCH', match: '/servicedesk/tickets/t1', data },
    { match: /./, data: [] },
  ])
}

function setViewport(desktop: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === SD_DESKTOP_QUERY ? desktop : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

beforeEach(() => {
  stubEventSource()
  search = new URLSearchParams()
  replace.mockReset()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('sdSplitTicketTabs', () => {
  it('makes the change tab primary only on change tickets', () => {
    expect(SD_TICKET_TABS.find((t) => t.id === 'change')?.primary).toBe(true)
    const { visible } = sdSplitTicketTabs(
      sdTicketTabsFor('agent', 'INCIDENT'),
      'history',
    )
    expect(visible.map((t) => t.id)).not.toContain('change')
  })
})

describe('SdSlaIndicator', () => {
  it('shows the remaining time with the clock name', () => {
    renderWithQuery(
      <SdSlaIndicator
        live={{
          state: 'ok',
          remaining: 130,
          dueAt: '2026-10-07T18:00:00.000Z',
          percentUsed: 20,
        }}
        label='Resolução'
      />,
    )
    const el = screen.getByText(/Resolução · .* restantes/)
    expect(el.getAttribute('data-sla-state')).toBe('ok')
  })

  it('drops the label and flags a breach', () => {
    renderWithQuery(
      <SdSlaIndicator
        live={{
          state: 'breached',
          remaining: -15,
          dueAt: '2026-10-07T18:00:00.000Z',
          percentUsed: 110,
        }}
        label='Resolução'
        showLabel={false}
      />,
    )
    const el = screen.getByText(/Atrasado/)
    expect(el.textContent).not.toContain('Resolução')
    expect(el.getAttribute('data-sla-state')).toBe('breached')
  })
})

describe('SdTicketSidebar — failures', () => {
  it('does not claim "Nenhuma" when a summary fails to load', async () => {
    routes(ticket(), [
      { match: `${TAB_URL}/tasks`, status: 500, error: 'Falhou' },
    ])
    renderWithQuery(
      <SdTicketSidebar
        workspaceId={WS}
        ticket={ticket()}
        config={CONFIG}
        agents={AGENTS}
        onPhaseChange={vi.fn()}
        onTab={vi.fn()}
      />,
    )
    expect(
      await screen.findByRole('button', { name: /^Tarefas\s*—/ }),
    ).toBeTruthy()
  })
})

describe('SdTicketScreen', () => {
  it('assigns the ticket to me from the header', async () => {
    setViewport(true)
    const spy = routes(ticket({ assignee: null }))
    renderWithQuery(
      <SdTicketScreen workspaceId={WS} slug='acme' ticketRef='INC-000001' />,
    )
    await screen.findByText('Servidor fora do ar')
    fireEvent.click(
      screen.getByRole('button', { name: /Atribuir — responsável: ninguém/ }),
    )
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Atribuir a mim' }),
    )
    await waitFor(() =>
      expect(
        spy.mock.calls.some(
          ([url, init]) =>
            String(url).endsWith('/servicedesk/tickets/t1') &&
            init?.method === 'PATCH' &&
            String(init.body).includes('"assigneeId":"u-agent"'),
        ),
      ).toBe(true),
    )
  })
})

describe('SdTicketScreen — atalhos de teclado', () => {
  function press(key: string, init: KeyboardEventInit = {}) {
    act(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key,
          bubbles: true,
          cancelable: true,
          ...init,
        }),
      )
    })
  }

  async function renderScreen(data?: SdTicketDTO) {
    setViewport(true)
    const spy = routes(data)
    renderWithQuery(
      <ShortcutsProvider>
        <SdTicketScreen workspaceId={WS} slug='acme' ticketRef='INC-000001' />
      </ShortcutsProvider>,
    )
    await screen.findByLabelText('Mensagem')
    return spy
  }

  it('R answers in public and Shift+R writes an internal note', async () => {
    await renderScreen()
    press('R', { shiftKey: true })
    await waitFor(() =>
      expect(document.activeElement?.id).toBe(SD_COMPOSER_INPUT_ID),
    )
    expect(
      screen
        .getByRole('radio', { name: 'Nota interna' })
        .getAttribute('aria-checked'),
    ).toBe('true')

    ;(document.activeElement as HTMLElement).blur()
    press('r')
    await waitFor(() =>
      expect(
        screen
          .getByRole('radio', { name: 'Público' })
          .getAttribute('aria-checked'),
      ).toBe('true'),
    )
    expect(document.activeElement?.id).toBe(SD_COMPOSER_INPUT_ID)
  })
})
