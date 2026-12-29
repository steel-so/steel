import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { fetchBody, mockFetch } from '@/src/__tests__/component-utils'
import { CrmFollowUpsSection } from '../crm-follow-ups-section'

const notify = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))

function task(overrides: Record<string, unknown>) {
  return {
    id: 't1',
    title: 'Retomar proposta',
    status: 'TODO',
    kind: 'FOLLOW_UP',
    dueDate: '2099-01-01T12:00:00.000Z',
    leadId: 'l1',
    ...overrides,
  }
}

describe('<CrmFollowUpsSection />', () => {
  it('schedules a follow-up from the "Amanhã" preset, linked to the lead', async () => {
    const fetchSpy = mockFetch([
      { match: /crm\/tasks\?/, data: [] },
      { method: 'POST', match: /crm\/tasks$/, data: task({}) },
    ])

    render(<CrmFollowUpsSection workspaceId='ws1' leadId='l1' />)
    await screen.findByText('Nenhum follow-up agendado.')

    fireEvent.change(screen.getByLabelText('Título do follow-up'), {
      target: { value: 'Retomar proposta' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Amanhã' }))

    await waitFor(() => expect(notify.success).toHaveBeenCalled())
    const body = fetchBody(fetchSpy, /crm\/tasks$/) as Record<string, unknown>
    expect(body).toMatchObject({
      kind: 'FOLLOW_UP',
      leadId: 'l1',
      title: 'Retomar proposta',
    })
    const due = new Date(body.dueDate as string)
    const tomorrow = new Date()
    tomorrow.setDate(tomorrow.getDate() + 1)
    expect(due.getDate()).toBe(tomorrow.getDate())
    expect(due.getHours()).toBe(9)
  })

  it('offers the other presets and the custom date', async () => {
    mockFetch([{ match: /crm\/tasks\?/, data: [] }])
    render(<CrmFollowUpsSection workspaceId='ws1' opportunityId='o1' />)

    expect(
      await screen.findByRole('button', { name: 'Em 3 dias' }),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Em 1 semana' })).toBeTruthy()
    expect(screen.getByLabelText('Data e hora do follow-up')).toBeTruthy()
    expect(
      (screen.getByRole('button', { name: 'Agendar' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
  })
})
