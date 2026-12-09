import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { CrmCommunicationBlockDTO } from '@/types/crm-communication-block'
import { BlockedBadge } from '../blocked-badge'
import { CommunicationBlockPanel } from '../communication-block-panel'

const privileged = vi.hoisted(() => ({ value: true }))
vi.mock('@/app/_components/workspace/workspace-permissions', () => ({
  useIsPrivileged: () => privileged.value,
  useCan: () => privileged.value,
}))
const notify = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))

const WS = 'ws_1'
const API = `/api/workspaces/${WS}/crm/communication-blocks`

function block(
  overrides: Partial<CrmCommunicationBlockDTO> = {},
): CrmCommunicationBlockDTO {
  return {
    id: 'b1',
    kind: 'EMAIL',
    value: 'fulano@empresa.com',
    channelScope: 'ALL',
    reason: 'COMPLAINT',
    note: null,
    source: 'USER',
    createdById: 'u1',
    createdAt: '2026-12-01T10:00:00.000Z',
    expiresAt: null,
    removedAt: null,
    removedById: null,
    removedReason: null,
    ...overrides,
  }
}

function page(items: CrmCommunicationBlockDTO[]) {
  return { items, total: items.length, page: 1, pageSize: 50 }
}

async function findBlockRows() {
  await screen.findByRole('columnheader', { name: /Valor/ })
  return screen.getAllByRole('row').slice(1)
}

// Base UI only commits a mouse selection that started on the item itself,
// so a pointerdown must precede the click.
async function chooseOption(trigger: HTMLElement, option: string) {
  fireEvent.click(trigger)
  const item = await screen.findByRole('option', { name: option })
  fireEvent.pointerDown(item, { pointerType: 'mouse' })
  fireEvent.click(item)
}

beforeEach(() => {
  privileged.value = true
  vi.clearAllMocks()
})

describe('CommunicationBlockPanel', () => {
  it('should list the blocks with reason and origin', async () => {
    mockFetch([
      {
        match: API,
        data: page([
          block(),
          block({
            id: 'b2',
            kind: 'DOMAIN',
            value: 'concorrente.com',
            reason: 'COMPETITOR',
            source: 'IMPORT',
          }),
        ]),
      },
    ])
    renderWithQuery(<CommunicationBlockPanel workspaceId={WS} />)

    const rows = await findBlockRows()
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent).toContain('fulano@empresa.com')
    expect(rows[0].textContent).toContain('Reclamação')
    expect(rows[1].textContent).toContain('Concorrente')
    expect(rows[1].textContent).toContain('Importação')
  })

  it('should show the empty state', async () => {
    mockFetch([{ match: API, data: page([]) }])
    renderWithQuery(<CommunicationBlockPanel workspaceId={WS} />)
    expect(
      await screen.findByText('Nenhum contato na lista de bloqueio'),
    ).toBeTruthy()
  })

  it('should offer to clear the filters when a search matches nothing', async () => {
    const spy = mockFetch([{ match: API, data: page([]) }])
    renderWithQuery(<CommunicationBlockPanel workspaceId={WS} />)
    await screen.findByText('Nenhum contato na lista de bloqueio')

    fireEvent.change(
      screen.getByPlaceholderText('Buscar e-mail, telefone ou domínio'),
      { target: { value: 'zzz' } },
    )
    expect(
      await screen.findByText('Nenhum resultado para a busca ou filtros'),
    ).toBeTruthy()
    expect(screen.queryByText('Nenhum contato na lista de bloqueio')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }))
    expect(
      await screen.findByText('Nenhum contato na lista de bloqueio'),
    ).toBeTruthy()
    expect(spy).toHaveBeenCalled()
  })

  it('should send the chosen filters to the API', async () => {
    const spy = mockFetch([{ match: API, data: page([]) }])
    renderWithQuery(<CommunicationBlockPanel workspaceId={WS} />)
    await screen.findByText('Nenhum contato na lista de bloqueio')

    fireEvent.click(screen.getByRole('button', { name: 'Filtrar' }))
    await chooseOption(
      await screen.findByRole('combobox', { name: 'Filtrar por motivo' }),
      'Concorrente',
    )
    await waitFor(() =>
      expect(
        spy.mock.calls.some(([url]) =>
          String(url).includes('reason=COMPETITOR'),
        ),
      ).toBe(true),
    )

    fireEvent.click(
      await screen.findByRole('checkbox', { name: 'Mostrar removidos' }),
    )
    await waitFor(() =>
      expect(
        spy.mock.calls.some(([url]) =>
          String(url).includes('includeRemoved=true'),
        ),
      ).toBe(true),
    )
  })

  it('should add a block through the dialog', async () => {
    const spy = mockFetch([
      { match: API, data: page([]) },
      { method: 'POST', match: API, status: 201, data: block() },
    ])
    renderWithQuery(<CommunicationBlockPanel workspaceId={WS} />)
    await screen.findByText('Nenhum contato na lista de bloqueio')

    fireEvent.click(screen.getByRole('button', { name: /Bloquear contato/ }))
    fireEvent.change(await screen.findByLabelText('Valor a bloquear'), {
      target: { value: 'fulano@empresa.com' },
    })
    await chooseOption(
      screen.getByRole('combobox', { name: 'Motivo do bloqueio' }),
      'Pedido jurídico',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear' }))

    await waitFor(() => expect(notify.success).toHaveBeenCalled())
    expect(fetchBody(spy, API)).toMatchObject({
      kind: 'EMAIL',
      value: 'fulano@empresa.com',
      channelScope: 'ALL',
      reason: 'LEGAL_REQUEST',
    })
  })

  it('should require a reason to unblock and send it', async () => {
    const spy = mockFetch([
      { match: API, data: page([block()]) },
      {
        method: 'POST',
        match: `${API}/b1/unblock`,
        data: block({ removedAt: '2026-12-02T10:00:00.000Z' }),
      },
    ])
    renderWithQuery(<CommunicationBlockPanel workspaceId={WS} />)

    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Ações de fulano@empresa.com',
      }),
    )
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Desbloquear' }),
    )
    const confirm = await screen.findByRole('button', {
      name: 'Confirmar desbloqueio',
    })
    expect((confirm as HTMLButtonElement).disabled).toBe(true)

    fireEvent.change(screen.getByLabelText('Motivo do desbloqueio'), {
      target: { value: 'Cliente pediu para voltar' },
    })
    expect((confirm as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(confirm)

    await waitFor(() => expect(notify.success).toHaveBeenCalled())
    expect(fetchBody(spy, `${API}/b1/unblock`)).toEqual({
      reason: 'Cliente pediu para voltar',
    })
  })

  it('should preview an import before writing', async () => {
    const spy = mockFetch([
      { match: API, data: page([]) },
      {
        method: 'POST',
        match: `${API}/import`,
        handler: (_url, init) => {
          const body = JSON.parse(String(init?.body))
          return {
            valid: 2,
            invalid: 1,
            duplicatesInFile: 1,
            alreadyBlocked: 0,
            invalidRows: [{ line: 4, error: 'Valor inválido' }],
            created: body.dryRun ? null : 2,
          }
        },
      },
    ])
    renderWithQuery(<CommunicationBlockPanel workspaceId={WS} />)
    await screen.findByText('Nenhum contato na lista de bloqueio')

    fireEvent.click(screen.getByRole('button', { name: /Importar CSV/ }))
    fireEvent.change(await screen.findByLabelText('Conteúdo do CSV'), {
      target: { value: 'valor\na@b.com\nc@d.com' },
    })
    const importButton = screen.getByRole('button', { name: 'Importar' })
    expect((importButton as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Pré-visualizar' }))
    const preview = await screen.findByTestId('import-preview')
    expect(preview.textContent).toContain('2 novo(s) para bloquear')
    expect(preview.textContent).toContain('Linha 4: Valor inválido')
    expect(fetchBody(spy, `${API}/import`)).toMatchObject({ dryRun: true })

    fireEvent.click(importButton)
    await waitFor(() => expect(notify.success).toHaveBeenCalled())
  })

  it('should sort the listed blocks from the Ordenar popover', async () => {
    mockFetch([
      {
        match: API,
        data: page([
          block({ id: 'b1', value: 'zeta@empresa.com' }),
          block({ id: 'b2', value: 'alfa@empresa.com' }),
        ]),
      },
    ])
    renderWithQuery(<CommunicationBlockPanel workspaceId={WS} />)
    await findBlockRows()

    fireEvent.click(screen.getByRole('button', { name: /^Ordenar/ }))
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: 'Valor',
      }),
    )

    const rows = await findBlockRows()
    expect(rows[0].textContent).toContain('alfa@empresa.com')
    expect(rows[1].textContent).toContain('zeta@empresa.com')
  })

  it('should be read-only for a regular member', async () => {
    privileged.value = false
    mockFetch([{ match: API, data: page([block()]) }])
    renderWithQuery(<CommunicationBlockPanel workspaceId={WS} />)

    await screen.findByText('fulano@empresa.com')
    expect(
      screen.queryByRole('button', { name: /Bloquear contato/ }),
    ).toBeNull()
    expect(screen.queryByRole('button', { name: /Importar CSV/ })).toBeNull()
    expect(
      screen.queryByRole('button', { name: /^Ações de fulano/ }),
    ).toBeNull()
    expect(
      screen.getByText('Só administradores podem alterar a lista.'),
    ).toBeTruthy()
  })
})

describe('BlockedBadge', () => {
  const match = {
    origin: 'blocklist' as const,
    blockId: 'b1',
    kind: 'EMAIL' as const,
    value: 'a@b.com',
    reason: 'COMPLAINT' as const,
  }

  it('should render for a blocked e-mail or phone', () => {
    const { unmount } = renderWithQuery(
      <BlockedBadge check={{ blockedEmail: match, blockedPhone: null }} />,
    )
    expect(screen.getByTestId('blocked-badge').textContent).toBe('Bloqueado')
    unmount()
    renderWithQuery(
      <BlockedBadge check={{ blockedEmail: null, blockedPhone: match }} />,
    )
    expect(screen.getByTestId('blocked-badge')).toBeTruthy()
  })

  it('should render nothing for a free contact', () => {
    renderWithQuery(<BlockedBadge check={undefined} />)
    expect(screen.queryByTestId('blocked-badge')).toBeNull()
  })
})
