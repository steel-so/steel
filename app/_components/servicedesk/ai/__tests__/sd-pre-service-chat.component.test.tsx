import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch, renderWithQuery } from '@/src/__tests__/component-utils'
import type { SdAiPreServiceReplyDTO } from '@/types/sd-ai'
import { SdPreServiceChat } from '../pre-service-chat'
import { AI_URL, SLUG, WS } from './sd-ai-fixtures'

const CONVERSATION_ID = 'conv-ai-1'

function reply(
  overrides: Partial<SdAiPreServiceReplyDTO> = {},
): SdAiPreServiceReplyDTO {
  return {
    conversation: {
      id: CONVERSATION_ID,
      mode: 'PRE_SERVICE',
      ticketId: null,
      outcome: null,
      messages: [
        {
          role: 'user',
          content: 'Minha VPN não conecta',
          at: '2026-09-21T12:00:00.000Z',
        },
        {
          role: 'assistant',
          content: 'Veja este artigo antes de abrirmos um chamado.',
          at: '2026-09-21T12:00:03.000Z',
          articles: [
            {
              id: 'a1',
              title: 'Como reinstalar a VPN',
              excerpt: 'Passo a passo da reinstalação',
            },
          ],
        },
      ],
      createdAt: '2026-09-21T12:00:00.000Z',
      updatedAt: '2026-09-21T12:00:03.000Z',
    },
    reply: 'Veja este artigo antes de abrirmos um chamado.',
    action: 'answer',
    articles: [
      {
        id: 'a1',
        title: 'Como reinstalar a VPN',
        excerpt: 'Passo a passo da reinstalação',
      },
    ],
    suggestOpenTicket: false,
    ticketDraft: {
      title: 'Minha VPN não conecta',
      description: 'Minha VPN não conecta',
      type: 'INCIDENT',
      categoryId: null,
      subcategoryId: null,
      serviceId: null,
      urgencyId: null,
    },
    ...overrides,
  }
}

async function sendFirstMessage(text = 'Minha VPN não conecta') {
  fireEvent.change(screen.getByLabelText('Mensagem para o assistente'), {
    target: { value: text },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Enviar mensagem' }))
}

describe('<SdPreServiceChat />', () => {
  it('suggests opening a ticket and reports the created one', async () => {
    const onTicketCreated = vi.fn()
    mockFetch([
      {
        method: 'POST',
        match: `${AI_URL}/pre-service/${CONVERSATION_ID}/ticket`,
        data: { id: 't9', number: 9, code: 'INC-000009' },
      },
      {
        method: 'POST',
        match: `${AI_URL}/pre-service`,
        data: reply({ suggestOpenTicket: true, action: 'open_ticket' }),
      },
    ])
    renderWithQuery(
      <SdPreServiceChat
        workspaceId={WS}
        slug={SLUG}
        onTicketCreated={onTicketCreated}
      />,
    )

    await sendFirstMessage()
    expect(
      await screen.findByText(/Posso abrir um chamado com o resumo/),
    ).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Abrir chamado/ }))
    expect(await screen.findByText('Chamado INC-000009 aberto')).toBeTruthy()
    expect(onTicketCreated).toHaveBeenCalledWith({
      id: 't9',
      number: 9,
      code: 'INC-000009',
    })
    expect(
      screen.getByRole('link', { name: 'Ver o chamado' }).getAttribute('href'),
    ).toBe(`/${SLUG}/servicedesk/tickets/9`)
  })
})
