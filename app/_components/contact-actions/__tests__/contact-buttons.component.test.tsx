import { fireEvent, screen, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  type WebPhoneApi,
  WebPhoneContext,
} from '@/app/_components/webphone/webphone-context'
import { WorkspacePermissionsProvider } from '@/app/_components/workspace/workspace-permissions'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { CallButton, WhatsAppButton } from '../contact-buttons'

const push = vi.hoisted(() => vi.fn())
const notify = vi.hoisted(() => ({
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
}))
const user = vi.hoisted(() => ({
  data: { pabxExtension: null, pabxDeviceId: null } as {
    pabxExtension: string | null
    pabxDeviceId: string | null
  },
}))
vi.mock('@/lib/notify', () => ({ notify }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}))
vi.mock('@/src/hooks/use-user', () => ({ useUser: () => user }))

const WS = 'ws1'
const SLUG = 'acme'
const API = `/api/workspaces/${WS}`

const line = (id: string, status = 'CONNECTED') => ({
  id,
  label: `Linha ${id}`,
  phoneNumber: '5511999990000',
  status,
})

const caps = (modules: string[] = ['CRM', 'COMMUNICATION']) => ({
  match: `${API}/ai/capabilities`,
  data: { modules },
})
const connections = (rows: ReturnType<typeof line>[]) => ({
  match: `${API}/whatsapp/connections`,
  data: rows,
})
const opened = (extra: Record<string, unknown> = {}) => ({
  conversationId: 'cv1',
  contactId: 'w1',
  connectionId: 'c1',
  phone: '5511988887777',
  optedOut: false,
  ...extra,
})
const failure = (status: number, code: string) => () =>
  new Response(
    JSON.stringify({
      success: false,
      statusCode: status,
      message: 'Falhou',
      error: { code },
    }),
    { status, headers: { 'content-type': 'application/json' } },
  )

const webPhone = (overrides: Partial<WebPhoneApi> = {}): WebPhoneApi => ({
  enabled: true,
  status: 'online',
  error: null,
  call: null,
  recordingNotice: null,
  dial: vi.fn(async () => undefined),
  answer: vi.fn(async () => undefined),
  hangup: vi.fn(async () => undefined),
  toggleMute: vi.fn(),
  sendDtmf: vi.fn(),
  reconnect: vi.fn(),
  ...overrides,
})

function withWebPhone(api: WebPhoneApi, children: ReactNode) {
  return (
    <WebPhoneContext.Provider value={api}>{children}</WebPhoneContext.Provider>
  )
}

const lead = { leadId: 'l1' }

beforeEach(() => {
  vi.clearAllMocks()
  user.data = { pabxExtension: null, pabxDeviceId: null }
})

describe('WhatsAppButton', () => {
  it('is off and says why without the Comunicação module', async () => {
    mockFetch([caps(['CRM'])])
    renderWithQuery(
      <WhatsAppButton workspaceId={WS} slug={SLUG} target={lead} />,
    )
    const button = (await screen.findByRole('button', {
      name: 'WhatsApp',
    })) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(button.title).toBe(
      'O módulo Comunicação não está habilitado neste workspace',
    )
  })

  it('is off and says why without the permission to start conversations', async () => {
    mockFetch([caps()])
    renderWithQuery(
      <WorkspacePermissionsProvider
        value={{ isPrivileged: false, permissions: { leads: ['VIEW'] } }}
      >
        <WhatsAppButton workspaceId={WS} slug={SLUG} target={lead} />
      </WorkspacePermissionsProvider>,
    )
    const button = (await screen.findByRole('button', {
      name: 'WhatsApp',
    })) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(button.title).toBe('Você não tem permissão para iniciar conversas')
  })

  it('is off and says why when no number is connected', async () => {
    mockFetch([caps(), connections([line('c1', 'DISCONNECTED')])])
    renderWithQuery(
      <WhatsAppButton workspaceId={WS} slug={SLUG} target={lead} />,
    )
    const button = (await screen.findByRole('button', {
      name: 'WhatsApp',
    })) as HTMLButtonElement
    await waitFor(() => expect(button.disabled).toBe(true))
    expect(button.title).toContain('Nenhum número de WhatsApp conectado')
  })

  it('is off when the record has no phone', async () => {
    mockFetch([caps(), connections([line('c1')])])
    renderWithQuery(
      <WhatsAppButton
        workspaceId={WS}
        slug={SLUG}
        target={{ personId: 'p1' }}
        hasPhone={false}
      />,
    )
    const button = (await screen.findByRole('button', {
      name: 'WhatsApp',
    })) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(button.title).toBe('Este cadastro não tem telefone')
  })

  it('opens the lead conversation in the inbox, with the clicked phone', async () => {
    const spy = mockFetch([
      caps(),
      connections([line('c1')]),
      {
        method: 'POST',
        match: `${API}/crm/leads/l1/whatsapp`,
        data: opened(),
      },
    ])
    renderWithQuery(
      <WhatsAppButton
        workspaceId={WS}
        slug={SLUG}
        target={lead}
        phone='+5511988887777'
      />,
    )
    const button = await screen.findByRole('button', { name: 'WhatsApp' })
    await waitFor(() =>
      expect((button as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(button)
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(`/${SLUG}/zap?conversa=cv1`),
    )
    expect(fetchBody(spy, `${API}/crm/leads/l1/whatsapp`)).toEqual({
      phone: '+5511988887777',
    })
  })

  it('opens a bare phone through the open-by-phone route', async () => {
    const spy = mockFetch([
      caps(),
      connections([line('c1')]),
      {
        method: 'POST',
        match: `${API}/whatsapp/conversations/open`,
        data: opened(),
      },
    ])
    renderWithQuery(
      <WhatsAppButton
        workspaceId={WS}
        slug={SLUG}
        target={{ phone: '11988887777', name: 'Ana' }}
        variant='icon'
        label='Abrir conversa no WhatsApp com Ana'
      />,
    )
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Abrir conversa no WhatsApp com Ana',
      }),
    )
    await waitFor(() => expect(push).toHaveBeenCalled())
    expect(fetchBody(spy, `${API}/whatsapp/conversations/open`)).toEqual({
      phone: '11988887777',
      name: 'Ana',
    })
  })

  it('asks which number to use when there are several', async () => {
    const spy = mockFetch([
      caps(),
      connections([line('c1'), line('c2')]),
      {
        method: 'POST',
        match: `${API}/customer-360/whatsapp`,
        data: opened({ connectionId: 'c2' }),
      },
    ])
    renderWithQuery(
      <WhatsAppButton
        workspaceId={WS}
        slug={SLUG}
        target={{ personId: 'p1' }}
      />,
    )
    await waitFor(() =>
      expect(
        screen
          .getByRole('button', { name: 'WhatsApp' })
          .getAttribute('aria-haspopup'),
      ).toBe('menu'),
    )
    fireEvent.click(screen.getByRole('button', { name: 'WhatsApp' }))
    expect(
      await screen.findByRole('menuitem', { name: /Linha c2/ }),
    ).toBeTruthy()
    expect(push).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('menuitem', { name: /Linha c2/ }))
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(`/${SLUG}/zap?conversa=cv1`),
    )
    expect(fetchBody(spy, `${API}/customer-360/whatsapp`)).toEqual({
      personId: 'p1',
      connectionId: 'c2',
    })
  })

  it('does not navigate when the contact is blocked on the number', async () => {
    mockFetch([
      caps(),
      connections([line('c1')]),
      {
        method: 'POST',
        match: `${API}/crm/leads/l1/whatsapp`,
        handler: failure(409, 'WHATSAPP_CONTACT_BLOCKED'),
      },
    ])
    renderWithQuery(
      <WhatsAppButton workspaceId={WS} slug={SLUG} target={lead} />,
    )
    const button = await screen.findByRole('button', { name: 'WhatsApp' })
    await waitFor(() =>
      expect((button as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(button)
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(notify.error.mock.calls[0]?.[0]).toBeInstanceOf(Error)
    expect(push).not.toHaveBeenCalled()
  })

  it('warns about an opt-out but still opens the conversation', async () => {
    mockFetch([
      caps(),
      connections([line('c1')]),
      {
        method: 'POST',
        match: `${API}/crm/leads/l1/whatsapp`,
        data: opened({ optedOut: true }),
      },
    ])
    renderWithQuery(
      <WhatsAppButton workspaceId={WS} slug={SLUG} target={lead} />,
    )
    const button = await screen.findByRole('button', { name: 'WhatsApp' })
    await waitFor(() =>
      expect((button as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(button)
    await waitFor(() => expect(push).toHaveBeenCalled())
    expect(notify.info).toHaveBeenCalledWith(
      expect.stringContaining('não receber transmissões'),
    )
  })

  it('renders no external link', async () => {
    mockFetch([caps(), connections([line('c1')])])
    const { container } = renderWithQuery(
      <WhatsAppButton workspaceId={WS} slug={SLUG} target={lead} />,
    )
    await screen.findByRole('button', { name: 'WhatsApp' })
    expect(container.querySelector('a')).toBeNull()
  })
})

describe('CallButton', () => {
  it('is off and says why without the Comunicação module', async () => {
    mockFetch([caps(['CRM'])])
    renderWithQuery(<CallButton workspaceId={WS} slug={SLUG} target={lead} />)
    const button = (await screen.findByRole('button', {
      name: 'Ligar',
    })) as HTMLButtonElement
    expect(button.disabled).toBe(true)
    expect(button.title).toContain('Comunicação')
  })

  it('asks for an extension before calling and opens nothing', async () => {
    const spy = mockFetch([caps(), connections([line('c1')])])
    renderWithQuery(<CallButton workspaceId={WS} slug={SLUG} target={lead} />)
    const button = await screen.findByRole('button', { name: 'Ligar' })
    await waitFor(() =>
      expect((button as HTMLButtonElement).disabled).toBe(false),
    )
    expect((button as HTMLButtonElement).title).toBe(
      'Configure seu ramal e device no perfil para ligar',
    )
    fireEvent.click(button)
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Configure seu ramal e device no perfil para ligar.',
      ),
    )
    expect(
      spy.mock.calls.some(
        ([url, init]) =>
          init?.method === 'POST' && String(url).includes('/whatsapp'),
      ),
    ).toBe(false)
  })

  it('dials through the browser phone, linked to the lead conversation', async () => {
    const api = webPhone()
    const spy = mockFetch([
      caps(),
      connections([line('c1')]),
      {
        method: 'POST',
        match: `${API}/crm/leads/l1/whatsapp`,
        data: opened(),
      },
    ])
    renderWithQuery(
      withWebPhone(
        api,
        <CallButton
          workspaceId={WS}
          slug={SLUG}
          target={lead}
          phone='+5511988887777'
        />,
      ),
    )
    const button = await screen.findByRole('button', { name: 'Ligar' })
    await waitFor(() =>
      expect((button as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(button)
    await waitFor(() => expect(api.dial).toHaveBeenCalled())
    expect(api.dial).toHaveBeenCalledWith('5511988887777', null, {
      conversationId: 'cv1',
    })
    expect(fetchBody(spy, `${API}/crm/leads/l1/whatsapp`)).toEqual({
      phone: '+5511988887777',
      intent: 'call',
    })
    expect(push).not.toHaveBeenCalled()
  })

  it('rings the PABX extension when there is no browser phone', async () => {
    user.data = { pabxExtension: '2001', pabxDeviceId: 'dev1' }
    const spy = mockFetch([
      caps(),
      connections([line('c1')]),
      {
        method: 'POST',
        match: `${API}/customer-360/whatsapp`,
        data: opened(),
      },
      {
        method: 'POST',
        match: `${API}/whatsapp/conversations/cv1/call`,
        data: { id: 'call1', conversationId: 'cv1', extension: '2001' },
      },
    ])
    renderWithQuery(
      <CallButton workspaceId={WS} slug={SLUG} target={{ personId: 'p1' }} />,
    )
    const button = await screen.findByRole('button', { name: 'Ligar' })
    await waitFor(() =>
      expect((button as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(button)
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith(
        'Atenda o ramal 2001 para falar com o contato.',
      ),
    )
    expect(fetchBody(spy, `${API}/customer-360/whatsapp`)).toEqual({
      personId: 'p1',
      intent: 'call',
    })
  })

  it('does not dial while the browser phone is on another call', async () => {
    const api = webPhone({
      call: {
        direction: 'out',
        number: '5511900000000',
        name: null,
        state: 'active',
        answeredAt: 1,
        muted: false,
        endReason: null,
      } as WebPhoneApi['call'],
    })
    const spy = mockFetch([caps(), connections([line('c1')])])
    renderWithQuery(
      withWebPhone(
        api,
        <CallButton workspaceId={WS} slug={SLUG} target={lead} />,
      ),
    )
    const button = await screen.findByRole('button', { name: 'Ligar' })
    await waitFor(() =>
      expect((button as HTMLButtonElement).disabled).toBe(false),
    )
    fireEvent.click(button)
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Já existe uma ligação em andamento.',
      ),
    )
    expect(api.dial).not.toHaveBeenCalled()
    expect(
      spy.mock.calls.some(([url]) => String(url).includes('/leads/')),
    ).toBe(false)
  })

  it('renders no tel: link', async () => {
    mockFetch([caps(), connections([line('c1')])])
    const { container } = renderWithQuery(
      <CallButton workspaceId={WS} slug={SLUG} target={lead} />,
    )
    await screen.findByRole('button', { name: 'Ligar' })
    expect(container.querySelector('a')).toBeNull()
  })
})
