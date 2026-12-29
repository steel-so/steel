import { fireEvent, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WorkspacePermissionsProvider } from '@/app/_components/workspace/workspace-permissions'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import type { WhatsAppFlowDTO } from '@/types/whatsapp-flow'
import { FlowEditor } from '../flow-editor'

vi.setConfig({ testTimeout: 30_000 })

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notify }))

const BASE = '/api/workspaces/ws_1/whatsapp/flows'

const baseFlow: WhatsAppFlowDTO = {
  id: 'flow_1',
  workspaceId: 'ws_1',
  connectionId: 'conn_1',
  name: 'Cadastro',
  description: null,
  category: 'SIGN_UP',
  status: 'DRAFT',
  definition: {
    screens: [
      {
        title: 'Cadastro',
        fields: [
          {
            key: 'nome',
            label: 'Nome',
            type: 'text',
            required: true,
            mapping: { target: 'lead', attribute: 'name' },
          },
          {
            key: 'servico',
            label: 'Serviço',
            type: 'select',
            required: false,
            options: [
              { id: 'a', title: 'Consulta' },
              { id: 'b', title: 'Retorno' },
            ],
          },
        ],
      },
    ],
  },
  bodyText: 'Preencha o cadastro',
  ctaLabel: 'Cadastrar',
  confirmationText: null,
  crmAction: 'NONE',
  sourceCrmFormId: null,
  metaFlowId: null,
  metaStatus: null,
  publishError: null,
  publishedVersion: 0,
  publishedAt: null,
  hasUnpublishedChanges: true,
  sendable: false,
  createdAt: '2026-10-01T12:00:00.000Z',
  updatedAt: '2026-10-01T12:00:00.000Z',
}

const render = (
  flow = baseFlow,
  extra: Parameters<typeof mockFetch>[0] = [],
) => {
  const spy = mockFetch([
    ...extra,
    { match: `${BASE}/flow_1`, data: flow },
    {
      match: `${BASE}/flow_1/responses`,
      data: { items: [], nextCursor: null },
    },
  ])
  renderWithQuery(<FlowEditor workspaceId='ws_1' slug='demo' flowId='flow_1' />)
  return spy
}

describe('<FlowEditor />', () => {
  it('saves before publishing a dirty flow and reports Meta’s answer', async () => {
    const spy = render(baseFlow, [
      { method: 'PATCH', match: `${BASE}/flow_1`, data: baseFlow },
      {
        method: 'POST',
        match: `${BASE}/flow_1/publish`,
        data: {
          flow: { ...baseFlow, status: 'PUBLISHED' },
          published: true,
        },
      },
    ])
    fireEvent.change(await screen.findByDisplayValue('Nome'), {
      target: { value: 'Seu nome' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Publicar' }))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith(
        'Formulário publicado na Meta',
      ),
    )
    expect(fetchBody(spy, `${BASE}/flow_1/publish`, 'POST')).toEqual({
      publish: true,
    })
  })

  it('uploads only a draft when asked', async () => {
    const spy = render(baseFlow, [
      {
        method: 'POST',
        match: `${BASE}/flow_1/publish`,
        data: { flow: baseFlow, published: false },
      },
    ])
    fireEvent.click(
      await screen.findByRole('button', { name: 'Enviar rascunho à Meta' }),
    )
    await waitFor(() =>
      expect(fetchBody(spy, `${BASE}/flow_1/publish`, 'POST')).toEqual({
        publish: false,
      }),
    )
  })

  it('lets non-admins read but not change', async () => {
    mockFetch([
      { match: `${BASE}/flow_1`, data: baseFlow },
      {
        match: `${BASE}/flow_1/responses`,
        data: { items: [], nextCursor: null },
      },
    ])
    renderWithQuery(
      <WorkspacePermissionsProvider
        value={{ isPrivileged: false, permissions: null }}
      >
        <FlowEditor workspaceId='ws_1' slug='demo' flowId='flow_1' />
      </WorkspacePermissionsProvider>,
    )
    expect(await screen.findByText('Somente leitura')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Publicar' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Adicionar tela' })).toBeNull()
    expect(
      (screen.getByDisplayValue('Nome') as HTMLInputElement).disabled,
    ).toBe(true)
  })
})
