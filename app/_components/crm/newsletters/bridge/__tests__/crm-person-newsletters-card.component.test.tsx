import { fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import type {
  CrmPersonNewsletterSubscriptionDTO,
  CrmPersonNewslettersDTO,
} from '@/src/schemas/crm-newsletter-bridge.schema'
import { CrmPersonNewslettersCard } from '../crm-person-newsletters-card'

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn() },
}))

import { notify } from '@/lib/notify'

const URL_BASE = '/api/workspaces/ws1/crm/people/p1/newsletters'

function subscription(
  overrides: Partial<CrmPersonNewsletterSubscriptionDTO> = {},
): CrmPersonNewsletterSubscriptionDTO {
  return {
    subscriberId: 's1',
    newsletterId: 'a',
    newsletterName: 'Novidades',
    newsletterArchived: false,
    email: 'ana@x.com',
    status: 'ACTIVE',
    source: 'MANUAL',
    consentAt: '2026-10-01T12:00:00.000Z',
    confirmedAt: '2026-10-02T12:00:00.000Z',
    unsubscribedAt: null,
    lastOpenedAt: '2026-10-20T12:00:00.000Z',
    lastClickedAt: null,
    canUnsubscribe: true,
    welcome: null,
    ...overrides,
  }
}

const data: CrmPersonNewslettersDTO = {
  personId: 'p1',
  emails: ['ana@x.com', 'ana@pessoal.com'],
  subscriptions: [
    subscription(),
    subscription({
      subscriberId: 's2',
      newsletterId: 'b',
      newsletterName: 'Antiga',
      newsletterArchived: true,
      status: 'UNSUBSCRIBED',
      unsubscribedAt: '2026-10-10T12:00:00.000Z',
      canUnsubscribe: false,
    }),
  ],
  available: [{ id: 'd', name: 'Dicas' }],
}

beforeEach(() => vi.clearAllMocks())

describe('<CrmPersonNewslettersCard />', () => {
  it('renders nothing without access', async () => {
    const fetchSpy = mockFetch([
      { match: URL_BASE, status: 403, error: 'Sem acesso' },
    ])
    const { container } = renderWithQuery(
      <CrmPersonNewslettersCard workspaceId='ws1' personId='p1' />,
    )
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled())
    await waitFor(() => expect(container.textContent).toBe(''))
  })

  it('subscribes the person to an available newsletter', async () => {
    const fetchSpy = mockFetch([
      { match: URL_BASE, data },
      {
        match: URL_BASE,
        method: 'POST',
        status: 201,
        data: {
          ...data,
          subscriptions: [
            ...data.subscriptions,
            subscription({
              subscriberId: 's3',
              newsletterId: 'd',
              newsletterName: 'Dicas',
              status: 'PENDING',
            }),
          ],
          available: [],
        },
      },
    ])
    renderWithQuery(
      <CrmPersonNewslettersCard workspaceId='ws1' personId='p1' />,
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Inscrever' }))
    expect(await screen.findByText('Inscrever em uma newsletter')).toBeTruthy()
    const dialogButtons = screen.getAllByRole('button', { name: 'Inscrever' })
    fireEvent.click(dialogButtons[dialogButtons.length - 1])

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith(
        'Enviamos o e-mail de confirmação',
      ),
    )
    const post = fetchSpy.mock.calls.find((c) => c[1]?.method === 'POST')
    expect(JSON.parse(String(post?.[1]?.body))).toEqual({
      newsletterId: 'd',
      email: 'ana@x.com',
    })
    expect(await screen.findByText('Dicas')).toBeTruthy()
  })

  it('unsubscribes after confirming', async () => {
    const fetchSpy = mockFetch([
      { match: URL_BASE, data },
      {
        match: `${URL_BASE}/s1`,
        method: 'DELETE',
        data: {
          ...data,
          subscriptions: [
            subscription({ status: 'UNSUBSCRIBED', canUnsubscribe: false }),
          ],
        },
      },
    ])
    renderWithQuery(
      <CrmPersonNewslettersCard workspaceId='ws1' personId='p1' />,
    )

    fireEvent.click(await screen.findByRole('button', { name: 'Descadastrar' }))
    expect(await screen.findByText('Descadastrar da newsletter?')).toBeTruthy()
    const confirm = screen.getAllByRole('button', { name: 'Descadastrar' })
    fireEvent.click(confirm[confirm.length - 1])

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith(
        'Pessoa descadastrada da newsletter',
      ),
    )
    expect(
      fetchSpy.mock.calls.some(
        (c) => String(c[0]).endsWith('/s1') && c[1]?.method === 'DELETE',
      ),
    ).toBe(true)
  })
})
