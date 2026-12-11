import { fireEvent, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { CrmCampaignDetailDTO } from '@/types/crm-campaign'
import { type CampaignDraft, draftFromCampaign } from '../campaign-draft'
import { CampaignWhatsAppPanel } from '../campaign-whatsapp-panel'
import { campaign, options, WS } from './fixtures'

vi.setConfig({ testTimeout: 20_000 })

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notify }))

const API = `/api/workspaces/${WS}/whatsapp`

function fullTemplate() {
  return {
    id: 'wt1',
    workspaceId: WS,
    connectionId: 'meta',
    name: 'promo_bf',
    language: 'pt_BR',
    category: 'MARKETING',
    status: 'APPROVED',
    components: [{ type: 'BODY', text: 'Oi' }],
    quality: 'GREEN',
    qualityUpdatedAt: null,
    statusReason: null,
    headerFormat: null,
    headerMediaUrl: null,
    buttons: [
      {
        id: 'b1',
        type: 'URL',
        label: 'Ver oferta',
        url: 'https://app.test/api/crm/campaigns/c/{{1}}',
        actions: [],
      },
      { id: 'b2', type: 'REPLY', label: 'Falar com vendas', actions: [] },
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }
}

function Harness({ initial }: { initial: CrmCampaignDetailDTO }) {
  const [draft, setDraft] = useState<CampaignDraft>(draftFromCampaign(initial))
  return (
    <CampaignWhatsAppPanel
      draft={draft}
      onChange={(patch) => setDraft((d) => ({ ...d, ...patch }))}
      options={options()}
      sampleLink='https://app.test/s/clinica'
      workspaceId={WS}
    />
  )
}

function setup() {
  notify.success.mockClear()
  notify.error.mockClear()
  return mockFetch([
    {
      method: 'PATCH',
      match: `${API}/templates/wt1/buttons`,
      data: fullTemplate(),
    },
    { match: `${API}/templates`, data: [fullTemplate()] },
  ])
}

describe('CampaignWhatsAppPanel template buttons', () => {
  it('keeps the summary and adds the editable buttons section', async () => {
    setup()
    renderWithQuery(
      <Harness
        initial={campaign({
          whatsappEnabled: true,
          whatsappConnectionId: 'meta',
          whatsappTemplateId: 'wt1',
        })}
      />,
    )

    expect(await screen.findByLabelText('Botões do template')).toBeTruthy()
    expect(screen.getByText(/leva ao destino da campanha/)).toBeTruthy()
    expect(screen.getByText(/2 ação\(ões\) configurada\(s\)/)).toBeTruthy()
    expect(
      screen.getByText(
        'Estas ações valem para o template e para todas as campanhas que o usam.',
      ),
    ).toBeTruthy()
  })

  it('saves the actions on the template', async () => {
    const fetchSpy = setup()
    renderWithQuery(
      <Harness
        initial={campaign({
          whatsappEnabled: true,
          whatsappConnectionId: 'meta',
          whatsappTemplateId: 'wt1',
        })}
      />,
    )
    fireEvent.click(
      await screen.findByRole('button', { name: 'Adicionar ação ao botão 2' }),
    )
    fireEvent.click(
      await screen.findByRole('menuitem', {
        name: /Responder automaticamente/,
      }),
    )
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    fireEvent.change(screen.getByLabelText('Texto da resposta'), {
      target: { value: 'Legal!' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar botões' }))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Botões salvos'),
    )
    const body = fetchBody(
      fetchSpy,
      `${API}/templates/wt1/buttons`,
      'PATCH',
    ) as { buttons: { actions: unknown[] }[] }
    expect(body.buttons[1]?.actions).toEqual([
      { kind: 'REPLY', text: 'Legal!' },
    ])
  })

  it('does not show the section when no template is chosen', async () => {
    setup()
    renderWithQuery(
      <Harness
        initial={campaign({
          whatsappEnabled: true,
          whatsappConnectionId: 'meta',
        })}
      />,
    )
    await screen.findByTestId('campaign-wa-template-wt1')
    expect(screen.queryByLabelText('Botões do template')).toBeNull()
  })
})
