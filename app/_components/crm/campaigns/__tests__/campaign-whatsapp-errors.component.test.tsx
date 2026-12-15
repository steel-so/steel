import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { CrmCampaignDashboard } from '../campaign-dashboard'
import { campaign, SLUG, stats, WS } from './fixtures'

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn() },
}))

const FAILED = {
  id: 'r9',
  name: 'Bia Lima',
  email: null,
  waId: '5511988880000',
  personId: 'p9',
  leadId: null,
  emailStatus: 'SKIPPED',
  emailSkipReason: 'not_selected',
  emailError: null,
  emailSentAt: null,
  emailDeliveredAt: null,
  emailOpenedAt: null,
  emailClickedAt: null,
  emailBouncedAt: null,
  unsubscribedAt: null,
  whatsappStatus: 'FAILED',
  whatsappSkipReason: null,
  whatsappError: '131049: This message was not delivered',
  whatsappSentAt: '2026-10-09T13:00:00.000Z',
  whatsappDeliveredAt: null,
  whatsappReadAt: null,
  whatsappClickedAt: null,
  whatsappRepliedAt: null,
  whatsappResendCount: 2,
  convertedAt: null,
}

const ERRORS = {
  sentCount: 100,
  failedCount: 37,
  failedPercent: 37,
  sendIntervalSeconds: 30,
  byCode: [
    {
      code: '131049',
      count: 30,
      percent: 30,
      title: 'x',
      resendRisky: true,
    },
    { code: '131056', count: 7, percent: 7, title: 'y', resendRisky: false },
  ],
}

function setup(errors: typeof ERRORS = ERRORS) {
  const c = campaign({
    status: 'COMPLETED',
    whatsappEnabled: true,
    sendIntervalSeconds: 30,
  })
  const spy = mockFetch([
    { match: '/crm/campaigns/c1/stats', data: stats() },
    { match: '/crm/campaigns/c1/whatsapp-errors', data: errors },
    {
      match: '/crm/campaigns/c1/recipients',
      data: { items: [FAILED], total: 37, page: 1, pageSize: 20 },
    },
    {
      method: 'POST',
      match: '/crm/campaigns/c1/resend',
      data: { requeued: 1, remaining: 0, sendIntervalSeconds: 30 },
    },
  ])
  renderWithQuery(
    <CrmCampaignDashboard workspaceId={WS} workspaceSlug={SLUG} campaign={c} />,
  )
  return spy
}

describe('WhatsApp errors and resend', () => {
  it('should list the failures by code with the interval beside them', async () => {
    setup()
    const card = await screen.findByRole('region', {
      name: 'Erros do WhatsApp',
    })
    expect(card.textContent).toMatch(/37 de 100/)
    expect(card.textContent).toMatch(/1 mensagem a cada 30 s/)
    expect(card.textContent).toMatch(/Erro 131049/)
    expect(card.textContent).toMatch(/30 \(30%\)/)
    const csv = within(card).getByRole('link', { name: /Baixar CSV/ })
    expect(csv.getAttribute('href')).toBe(
      `/api/workspaces/${WS}/crm/campaigns/c1/whatsapp-errors/export`,
    )
  })

  it('should warn that the CSV is cut when there are more than 5000 failures', async () => {
    setup({ ...ERRORS, failedCount: 6000, sentCount: 9000 })
    const card = await screen.findByRole('region', {
      name: 'Erros do WhatsApp',
    })
    expect(card.textContent).toMatch(/primeiros 5000 contatos/)
  })

  it('should not warn about the CSV when it fits', async () => {
    setup()
    const card = await screen.findByRole('region', {
      name: 'Erros do WhatsApp',
    })
    expect(card.textContent).not.toMatch(/primeiros 5000/)
  })

  it('should filter the contacts by the chosen code', async () => {
    const spy = setup()
    const card = await screen.findByRole('region', {
      name: 'Erros do WhatsApp',
    })
    fireEvent.click(
      within(card).getAllByRole('button', { name: 'Ver contatos' })[0],
    )
    await waitFor(() =>
      expect(
        spy.mock.calls.some(([url]) =>
          String(url).includes(
            'recipients?page=1&pageSize=20&errorCode=131049',
          ),
        ),
      ).toBe(true),
    )
    expect(screen.getByText(/Mostrando só o erro 131049/)).toBeTruthy()
  })

  it('should confirm one contact with the risk warning, then resend only that id', async () => {
    const spy = setup()
    const row = await screen.findByRole('button', {
      name: 'Reenviar para Bia Lima',
    })
    expect(screen.getByText(/Reenviado 2×/)).toBeTruthy()
    fireEvent.click(row)
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog.textContent).toMatch(/Reenviar para 1 contato com erro\?/)
    expect(dialog.textContent).toMatch(/é provável que falhe de novo/i)
    expect(dialog.textContent).toMatch(/1 mensagem a cada 30 s/)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reenviar' }))
    await waitFor(() =>
      expect(fetchBody(spy, '/crm/campaigns/c1/resend')).toEqual({
        recipientIds: ['r9'],
      }),
    )
  })

  it('should resend every failure in one batch request with the exact count', async () => {
    const spy = setup()
    fireEvent.click(await screen.findByRole('button', { name: /^Reenviar$/ }))
    fireEvent.click(
      await screen.findByRole('menuitem', {
        name: 'Reenviar todos com erro (37)',
      }),
    )
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog.textContent).toMatch(/Reenviar para 37 contatos com erro\?/)
    expect(dialog.textContent).toMatch(/cerca de 19 min/)
    fireEvent.click(within(dialog).getByRole('button', { name: 'Reenviar' }))
    await waitFor(() =>
      expect(fetchBody(spy, '/crm/campaigns/c1/resend')).toEqual({}),
    )
    expect(
      spy.mock.calls.filter(([, init]) => init?.method === 'POST').length,
    ).toBe(1)
  })
})
