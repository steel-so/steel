import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { WhatsappSettingsAudioTranscription } from '@/app/_components/whatsapp/settings/whatsapp-settings-audio-transcription'
import { MessageBubble } from '@/components/ui/chat/message-bubble'
import {
  fetchBody,
  mockFetch,
  renderWithQuery,
} from '@/src/__tests__/component-utils'
import { WHATSAPP_SETTINGS_DEFAULTS } from '@/src/mappers/whatsapp-settings.mapper'
import type { WhatsAppMessageDTO } from '@/types/whatsapp-message'

vi.setConfig({ testTimeout: 20_000 })

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notify }))

function audio(
  overrides: Partial<WhatsAppMessageDTO> = {},
): WhatsAppMessageDTO {
  return {
    id: 'm1',
    workspaceId: 'ws_1',
    conversationId: 'c1',
    direction: 'IN',
    type: 'AUDIO',
    text: null,
    mediaUrl: 'https://cdn/a.ogg',
    status: 'DELIVERED',
    senderUserId: null,
    sentByAi: false,
    replyToMessageId: null,
    reactionEmoji: null,
    reactedByContact: null,
    contactPayload: null,
    buttons: null,
    buttonPayload: null,
    createdAt: '2026-12-30T12:00:00.000Z',
    ...overrides,
  }
}

describe('<MessageBubble /> of an audio', () => {
  it('shows what was said, marked as automatic', () => {
    render(
      <MessageBubble
        message={audio({ transcript: 'Bom dia', transcriptStatus: 'DONE' })}
        onTranscribe={vi.fn()}
      />,
    )
    expect(screen.getByText('Transcrição automática')).toBeTruthy()
    expect(screen.getByText('Bom dia')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('folds a long transcript', () => {
    render(
      <MessageBubble message={audio({ transcript: 'palavra '.repeat(100) })} />,
    )
    const toggle = screen.getByRole('button', { name: 'Ver mais' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(toggle)
    expect(
      screen
        .getByRole('button', { name: 'Ver menos' })
        .getAttribute('aria-expanded'),
    ).toBe('true')
  })

  it('asks for the transcript of an old audio and retries a failed one', () => {
    const onTranscribe = vi.fn()
    const { rerender } = render(
      <MessageBubble message={audio()} onTranscribe={onTranscribe} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Transcrever' }))
    rerender(
      <MessageBubble
        message={audio({ transcriptStatus: 'FAILED' })}
        onTranscribe={onTranscribe}
      />,
    )
    expect(screen.getByText('Não foi possível transcrever')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(onTranscribe.mock.calls).toEqual([['m1'], ['m1']])
  })

  it('tells when it is running and when nobody speaks', () => {
    const { rerender } = render(
      <MessageBubble
        message={audio({ transcriptStatus: 'PENDING' })}
        onTranscribe={vi.fn()}
      />,
    )
    expect(screen.getByRole('status').textContent).toBe('Transcrevendo…')
    rerender(
      <MessageBubble
        message={audio({ transcriptStatus: 'EMPTY' })}
        onTranscribe={vi.fn()}
      />,
    )
    expect(screen.getByText('Sem fala no áudio')).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('offers nothing where transcription is not available', () => {
    render(<MessageBubble message={audio()} />)
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('<WhatsappSettingsAudioTranscription />', () => {
  it('turns the automatic transcription off', async () => {
    const settings = {
      workspaceId: 'ws_1',
      ...WHATSAPP_SETTINGS_DEFAULTS,
      callRecordingNotice: '',
    }
    const url = '/api/workspaces/ws_1/whatsapp/settings'
    const fetchSpy = mockFetch([
      { method: 'PATCH', match: url, data: settings },
      { match: url, data: settings },
    ])
    renderWithQuery(<WhatsappSettingsAudioTranscription workspaceId='ws_1' />)

    const toggle = await screen.findByRole('switch', {
      name: 'Transcrever os áudios da conversa',
    })
    expect(toggle.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(toggle)

    await waitFor(() => expect(notify.success).toHaveBeenCalled())
    expect(fetchBody(fetchSpy, url, 'PATCH')).toEqual({
      audioTranscriptionEnabled: false,
    })
  })
})
