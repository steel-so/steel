import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import type { CrmLeadDTO, CrmLeadStageEventDTO } from '@/types/crm-lead'
import { LeadStageMovePanel } from '../crm-lead-stage-panel'

const notify = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('@/lib/notify', () => ({ notify }))

const lead = { id: 'l1', stage: 'QUALIFIED' } as CrmLeadDTO

function stageEvent(
  overrides: Partial<CrmLeadStageEventDTO> = {},
): CrmLeadStageEventDTO {
  return {
    id: 'ev1',
    leadId: 'l1',
    fromStage: 'RECEIVED',
    toStage: 'QUALIFIED',
    mode: 'AUTOMATIC',
    event: 'COMMERCIAL_INTEREST',
    source: 'whatsapp',
    refId: null,
    actorId: null,
    previousSnapshot: null,
    createdAt: '2026-12-08T12:00:00.000Z',
    revertedAt: null,
    revertedById: null,
    ...overrides,
  }
}

function renderPanel(
  events: CrmLeadStageEventDTO[],
  props: { revertEventId?: string | null } = {},
) {
  const onChanged = vi.fn()
  const onRevertHandled = vi.fn()
  const fetchSpy = mockFetch([
    { match: '/stage-events/ev1/revert', method: 'POST', data: lead },
    { match: '/stage-events', data: events },
  ])
  renderWithQuery(
    <LeadStageMovePanel
      workspaceId='ws1'
      lead={lead}
      onChanged={onChanged}
      onRevertHandled={onRevertHandled}
      {...props}
    />,
  )
  return { fetchSpy, onChanged, onRevertHandled }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('<LeadStageMovePanel /> revert link', () => {
  it('should keep a Reverter button in the history', async () => {
    renderPanel([stageEvent()])
    expect(await screen.findByText('Reverter')).toBeTruthy()
  })

  it('should focus the entry and confirm before reverting', async () => {
    const { fetchSpy, onChanged, onRevertHandled } = renderPanel(
      [stageEvent(), stageEvent({ id: 'ev2' })],
      { revertEventId: 'ev1' },
    )

    expect(
      await screen.findByText('Reverter movimentação automática?'),
    ).toBeTruthy()
    expect(
      document
        .querySelector('[data-event-id="ev1"]')
        ?.getAttribute('data-focused'),
    ).toBe('true')
    expect(
      document
        .querySelector('[data-event-id="ev2"]')
        ?.getAttribute('data-focused'),
    ).toBeNull()
    expect(
      fetchSpy.mock.calls.some(([url]) => String(url).endsWith('/revert')),
    ).toBe(false)

    fireEvent.click(screen.getByTestId('lead-revert-confirm'))

    await waitFor(() => expect(onChanged).toHaveBeenCalled())
    expect(
      fetchSpy.mock.calls.some(
        ([url, init]) =>
          String(url).endsWith('/stage-events/ev1/revert') &&
          init?.method === 'POST',
      ),
    ).toBe(true)
    expect(notify.success).toHaveBeenCalledWith('Mudança de etapa desfeita')
    expect(onRevertHandled).toHaveBeenCalledTimes(1)
  })

  it('should drop the link without reverting when cancelled', async () => {
    const { fetchSpy, onRevertHandled } = renderPanel([stageEvent()], {
      revertEventId: 'ev1',
    })
    await screen.findByText('Reverter movimentação automática?')

    fireEvent.click(screen.getByText('Cancelar'))

    await waitFor(() => expect(onRevertHandled).toHaveBeenCalledTimes(1))
    expect(
      fetchSpy.mock.calls.some(([url]) => String(url).endsWith('/revert')),
    ).toBe(false)
  })

  it('should toast and drop the link for an unknown id', async () => {
    const { onRevertHandled } = renderPanel([stageEvent()], {
      revertEventId: 'ghost',
    })
    await waitFor(() => expect(onRevertHandled).toHaveBeenCalledTimes(1))
    expect(notify.error).toHaveBeenCalledWith(
      'Esta movimentação não foi encontrada no histórico do lead.',
    )
    expect(screen.queryByText('Reverter movimentação automática?')).toBeNull()
  })

  it('should toast and drop the link for an already reverted move', async () => {
    const { onRevertHandled } = renderPanel(
      [stageEvent({ revertedAt: '2026-12-08T13:00:00.000Z' })],
      { revertEventId: 'ev1' },
    )
    await waitFor(() => expect(onRevertHandled).toHaveBeenCalledTimes(1))
    expect(notify.info).toHaveBeenCalledWith(
      'Esta movimentação automática já foi revertida.',
    )
  })

  it('should surface a forbidden revert as a toast and still drop the link', async () => {
    const onRevertHandled = vi.fn()
    mockFetch([
      {
        match: '/stage-events/ev1/revert',
        method: 'POST',
        status: 403,
        error: 'Sem permissão para reverter',
      },
      { match: '/stage-events', data: [stageEvent()] },
    ])
    renderWithQuery(
      <LeadStageMovePanel
        workspaceId='ws1'
        lead={lead}
        onChanged={vi.fn()}
        revertEventId='ev1'
        onRevertHandled={onRevertHandled}
      />,
    )
    await screen.findByText('Reverter movimentação automática?')
    fireEvent.click(screen.getByTestId('lead-revert-confirm'))

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(notify.success).not.toHaveBeenCalled()
    await waitFor(() => expect(onRevertHandled).toHaveBeenCalledTimes(1))
  })

  it('should not ask anything without the link', async () => {
    renderPanel([stageEvent()])
    await screen.findByText('Reverter')
    expect(screen.queryByText('Reverter movimentação automática?')).toBeNull()
  })
})
