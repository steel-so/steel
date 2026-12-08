import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { fetchBody, mockFetch } from '@/src/__tests__/component-utils'
import { CrmDemoMeetingsSection } from '../crm-demo-meetings-section'

const notify = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))

function meeting(overrides: Record<string, unknown> = {}) {
  return {
    id: 'e1',
    title: 'Demonstração: Acme',
    startsAt: '2099-01-10T14:00:00.000Z',
    endsAt: '2099-01-10T14:45:00.000Z',
    kind: 'DEMO',
    status: 'SCHEDULED',
    format: 'ONLINE',
    location: 'https://meet.example.com/demo',
    attendees: [],
    ...overrides,
  }
}

describe('<CrmDemoMeetingsSection />', () => {
  it('lists demos with status and link, and offers the actions of a scheduled one', async () => {
    mockFetch([
      {
        match: /demo-meetings\?/,
        data: [
          meeting(),
          meeting({ id: 'e2', title: 'Demo antiga', status: 'CANCELED' }),
        ],
      },
    ])

    render(<CrmDemoMeetingsSection workspaceId='ws1' opportunityId='o1' />)

    expect(await screen.findByText('Demonstração: Acme')).toBeTruthy()
    expect(screen.getByText('Agendada')).toBeTruthy()
    expect(screen.getByText('Cancelada')).toBeTruthy()
    expect(screen.getAllByText(/meet\.example\.com/)).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: 'Reagendar' })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: 'Concluir' })).toHaveLength(1)
  })

  it('schedules a demo for the opportunity', async () => {
    const fetchSpy = mockFetch([
      { match: /demo-meetings\?/, data: [] },
      {
        method: 'POST',
        match: /opportunities\/o1\/demo-meetings$/,
        data: { meeting: meeting(), leadSync: 'NOT_APPLICABLE' },
      },
    ])

    render(<CrmDemoMeetingsSection workspaceId='ws1' opportunityId='o1' />)
    await screen.findByText('Nenhuma demonstração agendada.')

    fireEvent.change(screen.getByLabelText('Data e hora da demonstração'), {
      target: { value: '2099-01-10T14:00' },
    })
    fireEvent.change(
      screen.getByLabelText('Link ou endereço da demonstração'),
      { target: { value: 'https://meet.example.com/demo' } },
    )
    fireEvent.change(screen.getByLabelText('Participantes da demonstração'), {
      target: { value: 'ana@acme.com, beto@acme.com' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Agendar demonstração' }),
    )

    await waitFor(() => expect(notify.success).toHaveBeenCalled())
    expect(
      fetchBody(fetchSpy, /opportunities\/o1\/demo-meetings$/),
    ).toMatchObject({
      format: 'ONLINE',
      location: 'https://meet.example.com/demo',
      attendees: ['ana@acme.com', 'beto@acme.com'],
    })
  })

  it('warns when the lead meeting could not be registered', async () => {
    mockFetch([
      { match: /demo-meetings\?/, data: [] },
      {
        method: 'POST',
        match: /demo-meetings$/,
        data: { meeting: meeting(), leadSync: 'FAILED' },
      },
    ])

    render(<CrmDemoMeetingsSection workspaceId='ws1' opportunityId='o1' />)
    await screen.findByText('Nenhuma demonstração agendada.')
    fireEvent.change(screen.getByLabelText('Data e hora da demonstração'), {
      target: { value: '2099-01-10T14:00' },
    })
    fireEvent.click(
      screen.getByRole('button', { name: 'Agendar demonstração' }),
    )

    await waitFor(() => expect(notify.warning).toHaveBeenCalled())
  })

  it('cancels a scheduled demo', async () => {
    const fetchSpy = mockFetch([
      { match: /demo-meetings\?/, data: [meeting()] },
      { method: 'PATCH', match: /demo-meetings\/e1$/, data: meeting() },
    ])

    render(<CrmDemoMeetingsSection workspaceId='ws1' opportunityId='o1' />)
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }))

    await waitFor(() =>
      expect(fetchBody(fetchSpy, /demo-meetings\/e1$/, 'PATCH')).toEqual({
        action: 'cancel',
      }),
    )
  })

  it('hides the scheduling form for a lead without an opportunity', async () => {
    mockFetch([{ match: /demo-meetings\?/, data: [] }])
    render(<CrmDemoMeetingsSection workspaceId='ws1' leadId='l1' />)

    await screen.findByText('Nenhuma demonstração agendada.')
    expect(screen.queryByLabelText('Data e hora da demonstração')).toBeNull()
  })
})
