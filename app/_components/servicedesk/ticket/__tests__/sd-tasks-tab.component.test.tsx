import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import type { SdTicketTaskDTO } from '@/types/sd-ticket-task'
import { SdTicketTasksTab } from '../tabs/tasks-tab'
import {
  AGENTS,
  stubEventSource,
  TAB_URL,
  TICKET_ID,
  tabProps,
  user,
} from './sd-ticket-tab-fixtures'

function task(overrides: Partial<SdTicketTaskDTO> = {}): SdTicketTaskDTO {
  return {
    id: 'k1',
    ticketId: TICKET_ID,
    title: 'Trocar cabo',
    description: null,
    status: 'TODO',
    assignee: null,
    dueDate: null,
    completedAt: null,
    position: 0,
    overdue: false,
    createdBy: null,
    createdAt: '2026-09-21T12:00:00.000Z',
    updatedAt: '2026-09-21T12:00:00.000Z',
    ...overrides,
  }
}

const LIST = {
  items: [
    task(),
    task({
      id: 'k2',
      title: 'Atualizar firmware',
      status: 'DONE',
      completedAt: '2026-09-21T15:00:00.000Z',
      assignee: user('u-agent', 'Ana Agente'),
    }),
    task({
      id: 'k3',
      title: 'Ligar para o cliente',
      dueDate: '2026-09-01T12:00:00.000Z',
      overdue: true,
      description: 'Confirmar horário',
    }),
  ],
  progress: { done: 1, total: 3, percent: 33 },
}

function routes() {
  return mockFetch([
    { match: `${TAB_URL}/tasks`, data: LIST },
    { match: '/servicedesk/agents', data: AGENTS },
    { method: 'POST', match: `${TAB_URL}/tasks`, data: task({ id: 'new' }) },
    { method: 'PATCH', match: `${TAB_URL}/tasks/`, data: task() },
    { method: 'DELETE', match: `${TAB_URL}/tasks/`, data: null },
  ])
}

beforeEach(() => {
  stubEventSource()
})

describe('SdTicketTasksTab', () => {
  it('is agent-only', () => {
    const spy = routes()
    renderWithQuery(<SdTicketTasksTab {...tabProps('requester')} />)
    expect(screen.getByText(/restrita aos agentes/)).toBeTruthy()
    expect(spy).not.toHaveBeenCalled()
  })
})
