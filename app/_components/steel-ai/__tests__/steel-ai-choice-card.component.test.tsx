import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import type { AiChoiceCardDTO, AiMessageDTO } from '@/types/steel-ai'
import { SteelAiChoiceCard } from '../steel-ai-choice-card'
import { SteelAiTranscript } from '../steel-ai-transcript'
import { renderSteelAi } from './steel-ai-test-utils'

const single: AiChoiceCardDTO = {
  question: 'Qual canal da campanha?',
  kind: 'single',
  options: [
    { id: 'wa', label: 'WhatsApp', description: 'Mensagens pelo número' },
    { id: 'em', label: 'E-mail' },
  ],
  allowOther: true,
}

const confirm: AiChoiceCardDTO = {
  question: 'Incluir o canal e-mail também?',
  kind: 'confirm',
  options: [
    { id: 'yes', label: 'Sim' },
    { id: 'no', label: 'Não' },
  ],
  allowOther: false,
}

type Handler = ComponentProps<typeof SteelAiChoiceCard>['onAnswer']

/** `null` renders the card without a handler (the question is closed). */
function renderCard(
  card: AiChoiceCardDTO,
  onAnswer: Handler | null = vi.fn(() => true),
) {
  return renderSteelAi(
    <SteelAiChoiceCard
      callId='call_1'
      card={card}
      onAnswer={onAnswer ?? undefined}
    />,
  )
}

describe('<SteelAiChoiceCard /> — single', () => {
  it('reopens when the answer is rejected', async () => {
    renderCard(
      single,
      vi.fn(async () => false),
    )
    fireEvent.click(screen.getByRole('button', { name: /E-mail/ }))
    expect(await screen.findByRole('button', { name: /E-mail/ })).toBeTruthy()
  })
})

describe('<SteelAiChoiceCard /> — confirm', () => {
  it('answers Sim/Não with the fixed ids', async () => {
    const onAnswer = vi.fn(() => true)
    renderCard(confirm, onAnswer)
    fireEvent.click(screen.getByRole('button', { name: 'Não' }))
    await waitFor(() =>
      expect(onAnswer).toHaveBeenCalledWith({
        toolCallId: 'call_1',
        optionIds: ['no'],
        text: 'Não',
      }),
    )
  })
})

describe('<SteelAiChoiceCard /> — read-only states', () => {
  it('reads "Pergunta expirada" when the user moved on', () => {
    renderCard({ ...single, expired: true })
    const group = screen.getByRole('group', { name: 'Qual canal da campanha?' })
    expect(group.getAttribute('data-state')).toBe('expired')
    expect(within(group).getByText('Pergunta expirada')).toBeTruthy()
    expect(within(group).queryByRole('button')).toBeNull()
  })

  it('expires without a handler (nothing can answer it any more)', () => {
    renderCard(single, null)
    expect(screen.getByText('Pergunta expirada')).toBeTruthy()
  })
})

describe('<SteelAiTranscript /> — choice card expiry', () => {
  const reply: AiMessageDTO = {
    id: 'm2',
    conversationId: 'c1',
    role: 'ASSISTANT',
    content: '',
    toolCalls: [
      {
        id: 'call_1',
        name: 'ask_user_choice',
        label: 'Perguntando ao usuário',
        module: null,
        status: 'done',
        choiceCard: single,
      },
    ],
    pendingActions: [],
    attachments: [],
    createdAt: '2026-10-08T12:00:01.000Z',
  }

  function renderTranscript(pending: string | null) {
    mockFetch([{ match: '/feedback', data: [] }])
    return renderSteelAi(
      <SteelAiTranscript
        workspaceId='ws_1'
        messages={[reply]}
        pendingUserMessage={pending}
        live={null}
        onChoiceAnswer={vi.fn(() => true)}
      />,
    )
  }

  it('expires as soon as the user sends another message', () => {
    renderTranscript('Outra coisa')
    expect(screen.getByText('Pergunta expirada')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /WhatsApp/ })).toBeNull()
  })
})
