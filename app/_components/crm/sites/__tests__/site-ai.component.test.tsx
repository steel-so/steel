import { fireEvent, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'

import { encodeSiteAiEvent } from '@/src/lib/site-ai/sse'
import type { SiteAiContextDTO, SiteAiEvent, SiteAiStep } from '@/types/site-ai'

import { NewSiteDialog } from '../new-site-dialog'
import { fakeSite, WS } from './harness'

const push = vi.hoisted(() => vi.fn())
const notify = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }))
vi.mock('@/lib/notify', () => ({ notify }))

const BASE = `/api/workspaces/${WS}/crm/sites`

/** Visible text with non-breaking spaces (currency) as plain spaces. */
const textOf = (element: Element) =>
  (element.textContent ?? '').replace(/\s+/g, ' ')

function context(overrides: Partial<SiteAiContextDTO> = {}): SiteAiContextDTO {
  return {
    available: true,
    unavailableReason: null,
    brand: {
      companyName: 'Padaria Pão & Cia',
      logoUrl: 'https://cdn.example.com/logo.png',
      primaryColor: '#AA3300',
      website: '',
    },
    products: [
      {
        id: 'p1',
        name: 'Pão de fermentação',
        description: '',
        price: 'R$ 18,00',
      },
      { id: 'p2', name: 'Bolo de cenoura', description: '', price: 'R$ 45,00' },
    ],
    forms: [{ id: 'f1', name: 'Contato do site', publicToken: 'tok1' }],
    canCreateForm: true,
    quota: { usedUsd: 1, quotaUsd: 50, remainingUsd: 49, exceeded: false },
    estimate: {
      planUsd: 0.02,
      pageUsd: 0.04,
      sectionUsd: 0.03,
      rewriteUsd: 0.05,
      imagesUsd: 0.002,
      model: 'Claude',
    },
    models: [],
    estimates: {},
    defaultModelKey: null,
    ...overrides,
  }
}

const STEPS: SiteAiStep[] = [
  { id: 'theme', label: 'Criando tema…', status: 'pending' },
  { id: 'page:home', label: 'Montando a página Início…', status: 'pending' },
  { id: 'save', label: 'Salvando o site…', status: 'pending' },
]

function stream(events: SiteAiEvent[]): Response {
  return new Response(events.map(encodeSiteAiEvent).join(''), {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  })
}

function setupDialog(
  ctx: SiteAiContextDTO = context(),
  generate: () => Response | Promise<Response> = () =>
    stream([
      { type: 'steps', steps: STEPS },
      { type: 'step', id: 'theme', label: 'Tema criado', status: 'done' },
      {
        type: 'done',
        site: fakeSite({ id: 'site_ai' }),
        costUsd: 0.1,
        warnings: ['Revise a seção Contato.'],
        links: [],
        modelKey: 'anthropic:claude',
      },
    ]),
) {
  const spy = mockFetch([
    { method: 'POST', match: `${BASE}/ai/generate`, handler: generate },
    { match: `${BASE}/ai`, data: ctx },
  ])
  renderWithQuery(
    <NewSiteDialog open onOpenChange={vi.fn()} workspaceId={WS} slug='acme' />,
  )
  fireEvent.click(screen.getByTestId('site-template-ai'))
  return spy
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Gerar com IA', () => {
  it('shows the message of a request refused before the stream', async () => {
    setupDialog(
      context(),
      () =>
        new Response(
          JSON.stringify({
            success: false,
            message: 'A cota mensal de IA do workspace foi atingida.',
            error: { code: 'AI_QUOTA_EXCEEDED' },
          }),
          { status: 429, headers: { 'content-type': 'application/json' } },
        ),
    )
    fireEvent.change(await screen.findByLabelText('O que a empresa faz?'), {
      target: { value: 'Padaria artesanal com fermentação natural' },
    })
    fireEvent.click(screen.getByTestId('site-ai-submit'))
    expect(
      await screen.findByText('A cota mensal de IA do workspace foi atingida.'),
    ).toBeTruthy()
  })

  it('blocks the generation when the AI is unavailable or the quota is over', async () => {
    setupDialog(
      context({
        available: false,
        unavailableReason: 'A IA do CRM não está incluída no plano.',
      }),
    )
    expect(textOf(await screen.findByRole('alert'))).toContain(
      'não está incluída no plano',
    )
    fireEvent.change(screen.getByLabelText('O que a empresa faz?'), {
      target: { value: 'Padaria artesanal com fermentação natural' },
    })
    expect(
      (screen.getByTestId('site-ai-submit') as HTMLButtonElement).disabled,
    ).toBe(true)
  })
})
