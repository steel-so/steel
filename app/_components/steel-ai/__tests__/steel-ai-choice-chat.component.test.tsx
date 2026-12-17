import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchBody, mockFetch } from '@/src/__tests__/component-utils'
import type { AiChoiceCardDTO, AiMessageDTO } from '@/types/steel-ai'
import { SteelAiChat } from '../steel-ai-chat'
import {
  capabilities,
  conversation,
  renderSteelAi,
  sseResponse,
} from './steel-ai-test-utils'

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/ai/c1',
}))

afterEach(() => window.sessionStorage.clear())

const card: AiChoiceCardDTO = {
  question: 'Qual canal da campanha?',
  kind: 'single',
  options: [
    { id: 'wa', label: 'WhatsApp' },
    { id: 'em', label: 'E-mail' },
  ],
  allowOther: false,
}

const asked: AiMessageDTO[] = [
  {
    id: 'm1',
    conversationId: 'c1',
    role: 'USER',
    content: 'Quero criar uma campanha',
    toolCalls: [],
    pendingActions: [],
    attachments: [],
    createdAt: '2026-10-08T12:00:00.000Z',
  },
  {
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
        choiceCard: card,
      },
    ],
    pendingActions: [],
    attachments: [],
    createdAt: '2026-10-08T12:00:01.000Z',
  },
]

function routes(messages: AiMessageDTO[], postStatus = 200) {
  // Once a message was posted, the server's transcript has moved on: the
  // question is closed, so a refetch must not bring the open card back.
  let posted = false
  const afterPost = messages.map((message) => ({
    ...message,
    toolCalls: message.toolCalls.map((call) =>
      call.choiceCard && !call.choiceCard.answer
        ? { ...call, choiceCard: { ...call.choiceCard, expired: true } }
        : call,
    ),
  }))
  return mockFetch([
    { match: '/ai/capabilities', data: capabilities() },
    {
      match: /\/conversations\/c1\/messages$/,
      handler: () => (posted ? afterPost : messages),
    },
    {
      method: 'POST',
      match: /\/conversations\/c1\/messages$/,
      ...(postStatus >= 400
        ? { status: postStatus, error: 'Opção inválida: ela não foi oferecida' }
        : {
            handler: () => {
              posted = true
              return sseResponse([
                {
                  type: 'message.start',
                  conversationId: 'c1',
                  messageId: 'm9',
                },
                { type: 'text.delta', delta: 'Certo.' },
              ])
            },
          }),
    },
    { match: /\/conversations\/c1$/, data: conversation({ title: 'Campanha' }) },
  ])
}

describe('<SteelAiChat /> — choice card', () => {
  it('sends the label as the message and the ids as a structured answer', async () => {
    const spy = routes(asked)
    renderSteelAi(<SteelAiChat conversationId='c1' />)

    fireEvent.click(await screen.findByRole('button', { name: 'E-mail' }))

    await waitFor(() =>
      expect(fetchBody(spy, '/conversations/c1/messages')).toEqual(
        expect.objectContaining({
          content: 'E-mail',
          choiceAnswer: { toolCallId: 'call_1', optionIds: ['em'] },
        }),
      ),
    )
    // The bubble shows the label and the card is read-only.
    expect(await screen.findByText('Resposta:')).toBeTruthy()
  })

  it('renders an answered card read-only from the transcript', async () => {
    routes([
      asked[0],
      {
        ...asked[1],
        toolCalls: [
          {
            ...asked[1].toolCalls[0],
            choiceCard: {
              ...card,
              answer: { optionIds: ['wa'], labels: ['WhatsApp'] },
            },
          },
        ],
      },
    ])
    renderSteelAi(<SteelAiChat conversationId='c1' />)

    expect(await screen.findByText('Resposta:')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'E-mail' })).toBeNull()
  })

  it('shows a question the user already moved on from as expired', async () => {
    routes([
      ...asked.slice(0, 1),
      {
        ...asked[1],
        toolCalls: [
          { ...asked[1].toolCalls[0], choiceCard: { ...card, expired: true } },
        ],
      },
    ])
    renderSteelAi(<SteelAiChat conversationId='c1' />)
    expect(await screen.findByText('Pergunta expirada')).toBeTruthy()
  })

  it('expires the open question the moment the user sends another message', async () => {
    routes(asked)
    renderSteelAi(<SteelAiChat conversationId='c1' />)

    // The transcript loads after the composer: wait for the card itself.
    expect(
      await screen.findByRole('button', { name: 'WhatsApp' }),
    ).toBeTruthy()
    const box = await screen.findByLabelText('Mensagem para o Steel AI')
    fireEvent.change(box, { target: { value: 'Prefiro conversar antes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar mensagem' }))

    expect(await screen.findByText('Pergunta expirada')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'WhatsApp' })).toBeNull()
  })

  it('reopens the card and shows the server error when the answer is refused', async () => {
    routes(asked, 400)
    renderSteelAi(<SteelAiChat conversationId='c1' />)

    fireEvent.click(await screen.findByRole('button', { name: 'WhatsApp' }))

    expect(
      await screen.findByText('Opção inválida: ela não foi oferecida'),
    ).toBeTruthy()
    expect(await screen.findByRole('button', { name: 'WhatsApp' })).toBeTruthy()
  })
})
