import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import {
  LeadLocationFact,
  LeadOwnerFact,
  LeadSourceFact,
} from '../lead-fact-editors'

const permission = vi.hoisted(() => ({ canEdit: true }))
vi.mock('@/app/_components/workspace/workspace-permissions', () => ({
  useCan: () => permission.canEdit,
}))
const notify = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))

const WS = 'ws_1'
const LEAD_URL = `/api/workspaces/${WS}/crm/leads/l1`

const lead = {
  id: 'l1',
  ownerId: 'u1' as string | null,
  source: 'Apollo' as string | null,
  city: 'Recife' as string | null,
  state: 'PE' as string | null,
}

function setup() {
  return mockFetch([
    {
      match: '/crm/members',
      data: [
        { id: 'u1', name: 'Ana Souza', email: 'ana@x.com', image: null },
        { id: 'u2', name: 'Bia Lima', email: 'bia@x.com', image: null },
      ],
    },
    { method: 'PATCH', match: LEAD_URL, data: {} },
  ])
}

function renderOwner(onChanged = vi.fn()) {
  renderWithQuery(
    <div data-testid='cell'>
      <LeadOwnerFact
        workspaceId={WS}
        lead={lead}
        ownerName='Ana Souza'
        onChanged={onChanged}
      />
    </div>,
  )
  return onChanged
}

function renderLocation(onChanged = vi.fn()) {
  renderWithQuery(
    <div data-testid='cell'>
      <LeadLocationFact workspaceId={WS} lead={lead} onChanged={onChanged} />
    </div>,
  )
  return onChanged
}

function cell() {
  return within(screen.getByTestId('cell'))
}

describe('lead fact editors', () => {
  beforeEach(() => {
    permission.canEdit = true
    notify.error.mockClear()
  })

  it('sends the new ownerId and refreshes the lead', async () => {
    const spy = setup()
    const onChanged = renderOwner()
    fireEvent.click(cell().getByRole('button', { name: /vendedor/i }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Bia Lima' }))
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(fetchBody(spy, LEAD_URL, 'PATCH')).toEqual({ ownerId: 'u2' })
  })

  it('sends null when the seller is cleared', async () => {
    const spy = setup()
    renderOwner()
    fireEvent.click(cell().getByRole('button', { name: /vendedor/i }))
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Sem responsável' }),
    )
    await waitFor(() =>
      expect(fetchBody(spy, LEAD_URL, 'PATCH')).toEqual({ ownerId: null }),
    )
  })

  it('keeps a filled origin read-only, since the service locks it', () => {
    const spy = setup()
    renderWithQuery(
      <div data-testid='cell'>
        <LeadSourceFact workspaceId={WS} lead={lead} onChanged={vi.fn()} />
      </div>,
    )
    expect(cell().getByText('Apollo')).toBeTruthy()
    expect(cell().queryAllByRole('button')).toHaveLength(0)
    expect(fetchBody(spy, LEAD_URL, 'PATCH')).toBeUndefined()
  })

  it('sends the chosen origin while it is still empty', async () => {
    const spy = setup()
    renderWithQuery(
      <div data-testid='cell'>
        <LeadSourceFact
          workspaceId={WS}
          lead={{ ...lead, source: null }}
          onChanged={vi.fn()}
        />
      </div>,
    )
    fireEvent.click(cell().getByRole('button', { name: /origem/i }))
    fireEvent.click(await screen.findByRole('menuitem', { name: 'WhatsApp' }))
    await waitFor(() =>
      expect(fetchBody(spy, LEAD_URL, 'PATCH')).toEqual({ source: 'WhatsApp' }),
    )
  })

  it('saves city and UF together on Enter', async () => {
    const spy = setup()
    const onChanged = renderLocation()
    fireEvent.click(cell().getByRole('button', { name: 'Editar cidade e UF' }))
    fireEvent.change(cell().getByLabelText('Cidade'), {
      target: { value: 'São Paulo' },
    })
    const uf = cell().getByLabelText('UF')
    fireEvent.change(uf, { target: { value: 'sp' } })
    fireEvent.keyDown(uf, { key: 'Enter' })
    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(fetchBody(spy, LEAD_URL, 'PATCH')).toEqual({
      city: 'São Paulo',
      state: 'SP',
    })
  })

  it('rejects an invalid UF without calling the API', () => {
    const spy = setup()
    renderLocation()
    fireEvent.click(cell().getByRole('button', { name: 'Editar cidade e UF' }))
    const uf = cell().getByLabelText('UF')
    fireEvent.change(uf, { target: { value: 'S' } })
    fireEvent.keyDown(uf, { key: 'Enter' })
    expect(notify.error).toHaveBeenCalledWith(
      'UF inválida: use 2 letras, como SP.',
    )
    expect(fetchBody(spy, LEAD_URL, 'PATCH')).toBeUndefined()
  })

  it('cancels with Escape without saving', () => {
    const spy = setup()
    renderLocation()
    fireEvent.click(cell().getByRole('button', { name: 'Editar cidade e UF' }))
    const city = cell().getByLabelText('Cidade')
    fireEvent.change(city, { target: { value: 'Olinda' } })
    fireEvent.keyDown(city, { key: 'Escape' })
    expect(cell().getByText('Recife / PE')).toBeTruthy()
    expect(fetchBody(spy, LEAD_URL, 'PATCH')).toBeUndefined()
  })

  it('shows plain text without edit permission', () => {
    permission.canEdit = false
    setup()
    renderWithQuery(
      <div data-testid='cell'>
        <LeadLocationFact workspaceId={WS} lead={lead} onChanged={vi.fn()} />
        <LeadSourceFact workspaceId={WS} lead={lead} onChanged={vi.fn()} />
        <LeadOwnerFact
          workspaceId={WS}
          lead={lead}
          ownerName='Ana Souza'
          onChanged={vi.fn()}
        />
      </div>,
    )
    expect(cell().getByText('Recife / PE')).toBeTruthy()
    expect(cell().getByText('Apollo')).toBeTruthy()
    expect(cell().getByText('Ana Souza')).toBeTruthy()
    expect(cell().queryAllByRole('button')).toHaveLength(0)
  })
})
