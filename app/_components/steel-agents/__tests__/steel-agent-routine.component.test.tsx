import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { notify } from '@/lib/notify'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { SteelAgentDTO } from '@/types/steel-agent'
import { describeCron } from '../steel-agent-labels'
import { SteelAgentRoutine } from '../steel-agent-routine'

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

function makeAgent(patch: Partial<SteelAgentDTO> = {}): SteelAgentDTO {
  return {
    id: 'ag1',
    name: 'Triagem',
    mode: 'BOTH',
    enabled: true,
    triggerType: 'MANUAL',
    cron: null,
    eventKey: null,
    timezone: 'America/Sao_Paulo',
    nextRunAt: null,
    lastRunAt: null,
    canEdit: true,
    ...patch,
  } as SteelAgentDTO
}

const scheduled = {
  triggerType: 'SCHEDULE',
  cron: '0 8 * * 1-5',
  nextRunAt: '2026-01-05T11:00:00.000Z',
} as const

function setup(agent: SteelAgentDTO) {
  const spy = mockFetch([
    {
      match: /\/agents\/catalog$/,
      data: { canManage: true, events: [] },
    },
    {
      method: 'PATCH',
      match: /\/workspaces\/ws1\/agents\/ag1$/,
      data: { ...agent, version: null },
    },
  ])
  renderWithQuery(<SteelAgentRoutine workspaceId='ws1' agent={agent} />)
  return spy
}

function patches(spy: ReturnType<typeof mockFetch>) {
  return spy.mock.calls.filter(([, init]) => init?.method === 'PATCH')
}

describe('<SteelAgentRoutine />', () => {
  it('creates a routine from "Nova rotina"', async () => {
    const spy = setup(makeAgent())
    expect(screen.getByText(/Nenhuma rotina/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Nova rotina' }))
    fireEvent.click(screen.getByRole('button', { name: 'Criar rotina' }))
    await waitFor(() =>
      expect(fetchBody(spy, /agents\/ag1$/, 'PATCH')).toMatchObject({
        triggerType: 'SCHEDULE',
        cron: '0 8 * * 1-5',
        eventKey: null,
        enabled: true,
      }),
    )
  })

  it('tells a chat-only agent it now also runs on its own', async () => {
    const spy = setup(makeAgent({ mode: 'CHAT' }))
    fireEvent.click(screen.getByRole('button', { name: 'Nova rotina' }))
    fireEvent.click(screen.getByRole('button', { name: 'Criar rotina' }))
    await waitFor(() =>
      expect(fetchBody(spy, /agents\/ag1$/, 'PATCH')).toMatchObject({
        mode: 'BOTH',
      }),
    )
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith(
        'Rotina criada. O agente agora também roda sozinho (modo Ambos).',
      ),
    )
  })

  it('warns before saving that a chat-only agent moves to Ambos', () => {
    setup(makeAgent({ mode: 'CHAT' }))
    expect(screen.queryByText(/vai passar para o modo Ambos/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Nova rotina' }))
    expect(screen.getByText(/vai passar para o modo Ambos/)).toBeTruthy()
  })

  it('shows no mode notice when the agent is already Ambos', () => {
    setup(makeAgent({ mode: 'BOTH' }))
    fireEvent.click(screen.getByRole('button', { name: 'Nova rotina' }))
    expect(screen.queryByText(/vai passar para o modo Ambos/)).toBeNull()
  })

  it('hides the actions from a creator the server says cannot edit', () => {
    setup(
      makeAgent({ ...scheduled, createdById: 'u1', canEdit: false }),
    )
    expect(screen.getByText(/Triagem · Dias úteis às 8h/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Pausar rotina' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remover' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Nova rotina' })).toBeNull()
  })

  it('lists the routine with its schedule, next run and state', () => {
    setup(makeAgent(scheduled))
    expect(screen.getByText(/Triagem · Dias úteis às 8h/)).toBeTruthy()
    expect(screen.getByText('Rotina ativa')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Nova rotina' })).toBeNull()
  })

  it('pauses an active routine', async () => {
    const spy = setup(makeAgent(scheduled))
    fireEvent.click(screen.getByRole('button', { name: 'Pausar rotina' }))
    await waitFor(() =>
      expect(fetchBody(spy, /agents\/ag1$/, 'PATCH')).toMatchObject({
        enabled: false,
      }),
    )
  })

  it('offers "Retomar rotina" for a paused routine', async () => {
    const spy = setup(makeAgent({ ...scheduled, enabled: false }))
    expect(screen.getByText('Rotina pausada')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Retomar rotina' }))
    await waitFor(() =>
      expect(fetchBody(spy, /agents\/ag1$/, 'PATCH')).toMatchObject({
        enabled: true,
      }),
    )
  })

  it('does nothing when the removal is cancelled', async () => {
    const spy = setup(makeAgent(scheduled))
    fireEvent.click(screen.getByRole('button', { name: 'Remover' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(
      within(dialog).getByText(/histórico de execuções é mantido/),
    ).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
    expect(patches(spy)).toHaveLength(0)
  })

  it('removes the routine after confirming: back to manual', async () => {
    const spy = setup(makeAgent(scheduled))
    fireEvent.click(screen.getByRole('button', { name: 'Remover' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(patches(spy)).toHaveLength(0)
    expect(
      within(dialog).getByText(/histórico de execuções é mantido/),
    ).toBeTruthy()
    expect(within(dialog).queryByText(/Ambos/)).toBeNull()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remover' }))
    await waitFor(() =>
      expect(fetchBody(spy, /agents\/ag1$/, 'PATCH')).toEqual({
        triggerType: 'MANUAL',
        cron: null,
        eventKey: null,
      }),
    )
  })
})

describe('describeCron()', () => {
  it.each([
    ['0 9 * * 1-5', 'Dias úteis às 09:00'],
    ['30 7 * * *', 'Todo dia às 07:30'],
    ['0 9 * * 1', 'Segundas às 09:00'],
    ['0 8 15 * *', 'Dia 15 de cada mês às 08:00'],
    ['*/5 * * * *', 'Cron */5 * * * *'],
  ])('describes %s in Portuguese', (cron, label) => {
    expect(describeCron(cron)).toBe(label)
  })
})
