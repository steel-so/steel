import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { RecordNoteComposer, RecordTaskButton } from '../crm-record-quick-add'

const notify = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))

const WS = 'ws_1'
const KEYS = [['crm-lead-links', WS, 'l1']] as const

describe('RecordNoteComposer', () => {
  beforeEach(() => {
    notify.success.mockClear()
    notify.error.mockClear()
  })

  it('saves a note linked to the lead and refreshes the given queries', async () => {
    const spy = mockFetch([
      { method: 'POST', match: '/crm/notes', data: { id: 'n1' } },
    ])
    const { client } = renderWithQuery(
      <RecordNoteComposer
        workspaceId={WS}
        target={{ leadId: 'l1' }}
        queryKeys={KEYS}
      />,
    )
    const invalidate = vi.spyOn(client, 'invalidateQueries')

    fireEvent.click(screen.getByRole('button', { name: 'Nova nota' }))
    expect(screen.getByRole('button', { name: 'Salvar nota' })).toHaveProperty(
      'disabled',
      true,
    )
    fireEvent.change(screen.getByLabelText('Título da nota'), {
      target: { value: 'Ligação' },
    })
    fireEvent.change(screen.getByLabelText('Conteúdo da nota'), {
      target: { value: 'Pediu proposta' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nota' }))

    await waitFor(() => expect(notify.success).toHaveBeenCalled())
    expect(fetchBody(spy, /crm\/notes$/)).toEqual({
      leadId: 'l1',
      title: 'Ligação',
      body: 'Pediu proposta',
    })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: KEYS[0] })
    expect(screen.getByRole('button', { name: 'Nova nota' })).toBeTruthy()
  })

  it('reports a failed save and keeps the composer open', async () => {
    mockFetch([
      { method: 'POST', match: '/crm/notes', status: 500, error: 'Falhou' },
    ])
    renderWithQuery(
      <RecordNoteComposer
        workspaceId={WS}
        target={{ personId: 'p1' }}
        queryKeys={[]}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Nova nota' }))
    fireEvent.change(screen.getByLabelText('Conteúdo da nota'), {
      target: { value: 'x' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nota' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(screen.getByLabelText('Conteúdo da nota')).toBeTruthy()
  })
})

describe('RecordTaskButton', () => {
  it('creates a task linked to the record', async () => {
    const spy = mockFetch([
      { method: 'POST', match: '/crm/tasks', data: { id: 't1' } },
    ])
    renderWithQuery(
      <RecordTaskButton
        workspaceId={WS}
        target={{ leadId: 'l1' }}
        recordName='QA Lead Alfa'
        queryKeys={KEYS}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Nova tarefa' }))
    expect(screen.getByText('Vinculada a QA Lead Alfa.')).toBeTruthy()
    const create = screen.getByRole('button', { name: 'Criar tarefa' })
    expect(create).toHaveProperty('disabled', true)
    fireEvent.change(screen.getByLabelText('Título'), {
      target: { value: 'Enviar contrato' },
    })
    fireEvent.click(create)

    await waitFor(() => expect(spy).toHaveBeenCalled())
    expect(fetchBody(spy, /crm\/tasks$/)).toEqual({
      leadId: 'l1',
      title: 'Enviar contrato',
      kind: 'TASK',
    })
  })

  it('sends the due date as local noon so the picked day survives UTC', async () => {
    const spy = mockFetch([
      { method: 'POST', match: '/crm/tasks', data: { id: 't2' } },
    ])
    renderWithQuery(
      <RecordTaskButton
        workspaceId={WS}
        target={{ leadId: 'l1' }}
        recordName='QA Lead Alfa'
        queryKeys={KEYS}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Nova tarefa' }))
    fireEvent.change(screen.getByLabelText('Título'), {
      target: { value: 'Ligar' },
    })
    fireEvent.change(screen.getByLabelText('Prazo (opcional)'), {
      target: { value: '2026-12-15' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Criar tarefa' }))

    await waitFor(() => expect(spy).toHaveBeenCalled())
    const body = fetchBody(spy, /crm\/tasks$/) as { dueDate: string }
    const due = new Date(body.dueDate)
    expect([due.getFullYear(), due.getMonth() + 1, due.getDate()]).toEqual([
      2026, 12, 15,
    ])
    expect(due.getHours()).toBe(12)
  })
})
