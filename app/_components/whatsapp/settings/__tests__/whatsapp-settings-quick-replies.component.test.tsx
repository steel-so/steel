import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { WhatsappSettingsQuickReplies } from '../whatsapp-settings-quick-replies'

// Dialog/select flows render Base UI portals and wait on several fetches;
// the project default (5s) is too tight when the suite runs under load.
vi.setConfig({ testTimeout: 20_000 })

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notify }))

const BASE = '/api/workspaces/ws_1/whatsapp/quick-replies'

const quickReply = {
  id: 'qr_1',
  workspaceId: 'ws_1',
  shortcut: 'saudacao',
  title: 'Saudação',
  body: 'Olá {nome_cliente}, tudo bem?',
  mediaUrl: null,
  buttons: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

describe('<WhatsappSettingsQuickReplies />', () => {
  it('stores a shortcut typed with the slash bare and attaches a file', async () => {
    const fetchSpy = mockFetch([
      {
        method: 'POST',
        match: '/api/workspaces/ws_1/whatsapp/media/upload',
        data: { url: 'https://cdn.test/media/ws_1/tabela.pdf' },
      },
      { match: BASE, data: [] },
      { method: 'POST', match: BASE, data: quickReply },
    ])
    renderWithQuery(<WhatsappSettingsQuickReplies workspaceId='ws_1' />)

    fireEvent.click(
      screen.getByRole('button', { name: 'Nova mensagem rápida' }),
    )
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Atalho'), {
      target: { value: ' /tabela' },
    })
    expect(
      within(dialog).getByText(/Na conversa, digite \/tabela/),
    ).toBeTruthy()
    fireEvent.change(within(dialog).getByLabelText('Título'), {
      target: { value: 'Tabela' },
    })
    fireEvent.change(within(dialog).getByLabelText('Mensagem'), {
      target: { value: 'Segue a tabela.' },
    })
    fireEvent.change(within(dialog).getByLabelText('Anexo (opcional)'), {
      target: {
        files: [new File(['%PDF'], 'tabela.pdf', { type: 'application/pdf' })],
      },
    })
    // The file name shows in the attachment row and in the preview.
    expect(
      (await within(dialog).findAllByText('tabela.pdf')).length,
    ).toBeGreaterThan(0)

    // Removing and re-attaching keeps the last file.
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Remover anexo' }),
    )
    expect(within(dialog).queryByText('tabela.pdf')).toBeNull()
    fireEvent.click(
      within(dialog).getByRole('button', { name: /Anexar arquivo/ }),
    )
    fireEvent.change(within(dialog).getByLabelText('Anexo (opcional)'), {
      target: {
        files: [new File(['%PDF'], 'tabela.pdf', { type: 'application/pdf' })],
      },
    })
    await within(dialog).findAllByText('tabela.pdf')

    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Mensagem rápida criada'),
    )
    expect(fetchBody(fetchSpy, /quick-replies$/)).toEqual({
      shortcut: 'tabela',
      title: 'Tabela',
      body: 'Segue a tabela.',
      mediaUrl: 'https://cdn.test/media/ws_1/tabela.pdf',
    })
  })
})

describe('<WhatsappSettingsQuickReplies /> buttons', () => {
  const withButtons = {
    ...quickReply,
    buttons: [
      {
        id: 'b1',
        type: 'REPLY',
        label: 'Sim',
        actions: [{ kind: 'SET_STATUS', status: 'CLOSED' }],
      },
    ],
  }

  async function openEdit(routes: Parameters<typeof mockFetch>[0] = []) {
    notify.success.mockClear()
    notify.error.mockClear()
    const fetchSpy = mockFetch([
      ...routes,
      { match: BASE, data: [withButtons] },
      { method: 'PATCH', match: `${BASE}/qr_1`, data: withButtons },
    ])
    renderWithQuery(<WhatsappSettingsQuickReplies workspaceId='ws_1' />)
    fireEvent.click(
      await screen.findByRole('button', { name: 'Editar /saudacao' }),
    )
    const dialog = await screen.findByRole('dialog')
    return { fetchSpy, dialog }
  }

  it('edits a quick reply, previews it and warns about provider limits', async () => {
    const { dialog, fetchSpy } = await openEdit()

    expect(within(dialog).getByText('Editar mensagem rápida')).toBeTruthy()
    expect(
      (within(dialog).getByLabelText('Título') as HTMLInputElement).value,
    ).toBe('Saudação')
    // Preview renders the variables with sample values.
    expect(within(dialog).getByText('Olá Maria, tudo bem?')).toBeTruthy()
    expect(within(dialog).getByText(/Z-API os botões dependem/)).toBeTruthy()
    expect(within(dialog).queryByText(/não dá para misturar/)).toBeNull()

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Adicionar botão' }),
    )
    fireEvent.click(await screen.findByRole('menuitem', { name: /Link/ }))
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    expect(within(dialog).getByText(/não dá para misturar/)).toBeTruthy()

    fireEvent.change(within(dialog).getByLabelText('Texto do botão 2'), {
      target: { value: 'Site' },
    })
    fireEvent.change(within(dialog).getByLabelText('Link do botão 2'), {
      target: { value: 'ftp://x.test' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))
    expect(notify.error).toHaveBeenCalledWith(
      'Botão 2: informe um link válido (https://…)',
    )

    fireEvent.change(within(dialog).getByLabelText('Link do botão 2'), {
      target: { value: 'https://x.test' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Mensagem rápida atualizada'),
    )
    expect(fetchBody(fetchSpy, `${BASE}/qr_1`, 'PATCH')).toEqual({
      shortcut: 'saudacao',
      title: 'Saudação',
      body: 'Olá {nome_cliente}, tudo bem?',
      buttons: [
        withButtons.buttons[0],
        { id: 'b2', type: 'URL', label: 'Site', url: 'https://x.test' },
      ],
    })
  })
})
