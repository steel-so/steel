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

const multi: AiChoiceCardDTO = {
  question: 'Quais listas?',
  kind: 'multi',
  options: [
    { id: 'l1', label: 'Clínicas PR — 312 contatos' },
    { id: 'l2', label: 'Hotéis SP — 80 contatos' },
    { id: 'l3', label: 'Escolas — 1 contato' },
  ],
  allowOther: false,
}

const entity: AiChoiceCardDTO = {
  question: 'Qual lista?',
  kind: 'entity',
  entityType: 'mailing_list',
  options: [
    { id: 'l1', label: 'Clínicas PR — 312 contatos' },
    { id: 'l2', label: 'Hotéis São Paulo — 80 contatos' },
    { id: 'l3', label: 'Escolas — 1 contato' },
  ],
  allowOther: false,
  truncated: true,
  total: 120,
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
  it('shows the options as buttons and answers with the clicked id', async () => {
    const onAnswer = vi.fn(() => true)
    renderCard(single, onAnswer)

    const group = screen.getByRole('group', { name: 'Qual canal da campanha?' })
    expect(within(group).getByText('Mensagens pelo número')).toBeTruthy()
    fireEvent.click(within(group).getByRole('button', { name: /WhatsApp/ }))

    await waitFor(() =>
      expect(onAnswer).toHaveBeenCalledWith({
        toolCallId: 'call_1',
        optionIds: ['wa'],
        text: 'WhatsApp',
      }),
    )
    // Read-only right away, with the chosen label.
    expect(screen.getByText('Resposta:')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /E-mail/ })).toBeNull()
  })

  it('reopens when the answer is rejected', async () => {
    renderCard(
      single,
      vi.fn(async () => false),
    )
    fireEvent.click(screen.getByRole('button', { name: /E-mail/ }))
    expect(await screen.findByRole('button', { name: /E-mail/ })).toBeTruthy()
  })

  it('keeps the options inert while the reply is streaming', () => {
    renderSteelAi(
      <SteelAiChoiceCard
        callId='call_1'
        card={single}
        disabled
        onAnswer={vi.fn()}
      />,
    )
    expect(
      (screen.getByRole('button', { name: /WhatsApp/ }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
  })
})

describe('<SteelAiChoiceCard /> — Outro', () => {
  it('sends the free text, trimmed, with no ids', async () => {
    const onAnswer = vi.fn(() => true)
    renderCard(single, onAnswer)

    fireEvent.click(screen.getByRole('button', { name: 'Outro...' }))
    const input = screen.getByRole('textbox', { name: 'Sua resposta' })
    expect(document.activeElement).toBe(input)
    const send = screen.getByRole('button', { name: 'Enviar' })
    expect((send as HTMLButtonElement).disabled).toBe(true)

    fireEvent.change(input, { target: { value: '  Telegram  ' } })
    fireEvent.click(send)

    await waitFor(() =>
      expect(onAnswer).toHaveBeenCalledWith({
        toolCallId: 'call_1',
        optionIds: [],
        other: 'Telegram',
        text: 'Telegram',
      }),
    )
  })

  it('closes with Escape and brings the focus back', async () => {
    renderCard(single)
    fireEvent.click(screen.getByRole('button', { name: 'Outro...' }))
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Sua resposta' }), {
      key: 'Escape',
    })
    expect(screen.queryByRole('textbox', { name: 'Sua resposta' })).toBeNull()
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getByRole('button', { name: 'Outro...' }),
      ),
    )
  })

  it('does not offer it when the question does not allow it', () => {
    renderCard(confirm)
    expect(screen.queryByRole('button', { name: 'Outro...' })).toBeNull()
  })
})

describe('<SteelAiChoiceCard /> — multi', () => {
  it('needs a pick and confirms all the checked ids', async () => {
    const onAnswer = vi.fn(() => true)
    renderCard(multi, onAnswer)

    const confirmButton = screen.getByRole('button', { name: 'Confirmar' })
    expect((confirmButton as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(screen.getByRole('checkbox', { name: /Clínicas PR/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Escolas/ }))
    const ready = screen.getByRole('button', { name: 'Confirmar (2)' })
    fireEvent.click(ready)

    await waitFor(() =>
      expect(onAnswer).toHaveBeenCalledWith({
        toolCallId: 'call_1',
        optionIds: ['l1', 'l3'],
        text: 'Clínicas PR — 312 contatos, Escolas — 1 contato',
      }),
    )
  })

  it('unchecks an option', () => {
    renderCard(multi)
    const box = screen.getByRole('checkbox', { name: /Hotéis/ })
    fireEvent.click(box)
    expect((box as HTMLInputElement).checked).toBe(true)
    fireEvent.click(box)
    expect((box as HTMLInputElement).checked).toBe(false)
    expect(
      (screen.getByRole('button', { name: 'Confirmar' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
  })
})

describe('<SteelAiChoiceCard /> — entity', () => {
  it('filters the offered options ignoring case and accents', () => {
    renderCard(entity)
    expect(screen.getAllByRole('button', { name: /contato/ })).toHaveLength(3)

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar opção' }), {
      target: { value: 'sao paulo' },
    })
    expect(screen.getAllByRole('button', { name: /contato/ })).toHaveLength(1)
    expect(screen.getByRole('button', { name: /Hotéis São Paulo/ })).toBeTruthy()

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar opção' }), {
      target: { value: 'zzz' },
    })
    expect(screen.getByText('Nenhuma opção encontrada.')).toBeTruthy()
  })

  it('answers with the id of the picked record and says the list was cut', async () => {
    const onAnswer = vi.fn(() => true)
    renderCard(entity, onAnswer)
    expect(screen.getByText(/Mostrando 3 de 120/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Escolas/ }))
    await waitFor(() =>
      expect(onAnswer).toHaveBeenCalledWith({
        toolCallId: 'call_1',
        optionIds: ['l3'],
        text: 'Escolas — 1 contato',
      }),
    )
  })

  it('picks the only match with Enter in the search box', async () => {
    const onAnswer = vi.fn(() => true)
    renderCard(entity, onAnswer)
    const search = screen.getByRole('searchbox', { name: 'Buscar opção' })
    fireEvent.change(search, { target: { value: 'clinicas' } })
    fireEvent.submit(search.closest('form') as HTMLFormElement)
    await waitFor(() =>
      expect(onAnswer).toHaveBeenCalledWith(
        expect.objectContaining({ optionIds: ['l1'] }),
      ),
    )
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
  it('shows the chosen labels once answered, with nothing to click', () => {
    renderCard({
      ...multi,
      answer: { optionIds: ['l1', 'l2'], labels: ['Clínicas PR', 'Hotéis SP'] },
    })
    const group = screen.getByRole('group', { name: 'Quais listas?' })
    expect(group.getAttribute('data-state')).toBe('answered')
    expect(within(group).getByText('Clínicas PR, Hotéis SP')).toBeTruthy()
    expect(within(group).queryByRole('button')).toBeNull()
    expect(within(group).queryByRole('checkbox')).toBeNull()
  })

  it('shows the free text of an "Outro" answer', () => {
    renderCard({
      ...single,
      answer: { optionIds: [], labels: [], other: 'Telegram' },
    })
    expect(screen.getByText('Telegram')).toBeTruthy()
  })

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

  it('is answerable while it is the last message', () => {
    renderTranscript(null)
    expect(screen.getByRole('button', { name: /WhatsApp/ })).toBeTruthy()
  })

  it('expires as soon as the user sends another message', () => {
    renderTranscript('Outra coisa')
    expect(screen.getByText('Pergunta expirada')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /WhatsApp/ })).toBeNull()
  })
})
