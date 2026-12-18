import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { AiConversationModeDTO } from '@/types/steel-ai'
import { SteelAiComposer } from '../steel-ai-composer'
import {
  filterMentionOptions,
  mentionableAgents,
  mentionedAgents,
  mentionTriggerOf,
  type SteelAiMentionOption,
  withoutMention,
} from '../steel-ai-mention-picker'
import { highlightMentions } from '../steel-ai-transcript'

const AGENTS: SteelAiMentionOption[] = [
  { id: 'a1', name: 'Financeiro', description: 'Cobranças e notas' },
  { id: 'a2', name: 'Suporte', description: null },
  { id: 'a3', name: 'Agente Vendas', description: 'Funil comercial' },
]

function Harness({
  onSubmit = vi.fn(),
  onValue,
  initial = '',
}: {
  onSubmit?: () => void
  onValue?: (value: string) => void
  initial?: string
}) {
  const [value, setValue] = useState(initial)
  const [mode, setMode] = useState<AiConversationModeDTO>('EXPLORE')
  return (
    <SteelAiComposer
      value={value}
      onChange={(next) => {
        setValue(next)
        onValue?.(next)
      }}
      onSubmit={onSubmit}
      mode={mode}
      onModeChange={setMode}
      agentModeEnabled
      mentionAgents={AGENTS}
    />
  )
}

const textbox = () =>
  screen.getByLabelText('Mensagem para o Steel AI') as HTMLTextAreaElement
const type = (value: string) =>
  fireEvent.change(textbox(), { target: { value } })
const key = (k: string) => fireEvent.keyDown(textbox(), { key: k })

describe('mention helpers', () => {
  it('finds the "@" at the start or after a space only', () => {
    expect(mentionTriggerOf('@fin', 4)).toEqual({ start: 0, query: 'fin' })
    expect(mentionTriggerOf('Peça ao @Su', 11)).toEqual({
      start: 8,
      query: 'su',
    })
    expect(mentionTriggerOf('a@b', 3)).toBeNull()
    expect(mentionTriggerOf('@Suporte pronto', 15)).toBeNull()
  })

  it('filters by prefix first, then by contained text', () => {
    expect(filterMentionOptions(AGENTS, '').map((o) => o.id)).toEqual([
      'a1',
      'a2',
      'a3',
    ])
    expect(filterMentionOptions(AGENTS, 'ven').map((o) => o.id)).toEqual(['a3'])
    expect(filterMentionOptions(AGENTS, 'zzz')).toEqual([])
  })

  it('reads the mentioned agents from the text, whole names only', () => {
    expect(
      mentionedAgents('Peça ao @Financeiro, depois @Suporte', AGENTS).map(
        (o) => o.id,
      ),
    ).toEqual(['a1', 'a2'])
    expect(mentionedAgents('@Financeiros', AGENTS)).toEqual([])
    expect(mentionedAgents('financeiro@Suporte', AGENTS)).toEqual([])
    expect(mentionedAgents('@Agente Vendas ok', AGENTS)[0]?.id).toBe('a3')
  })

  it('removes one mention from the text', () => {
    expect(withoutMention('Peça ao @Financeiro agora', 'Financeiro')).toBe(
      'Peça ao agora',
    )
  })

  it('keeps out the system agent, the chat agent and paused agents', () => {
    const base = {
      description: null,
      enabled: true,
      isSystem: false,
      mode: 'CHAT' as const,
    }
    const list = mentionableAgents(
      [
        { ...base, id: 'ok', name: 'Ok' },
        { ...base, id: 'sys', name: 'Steel AI', isSystem: true },
        { ...base, id: 'me', name: 'Eu' },
        { ...base, id: 'off', name: 'Pausado', enabled: false },
        { ...base, id: 'auto', name: 'Rotina', mode: 'AUTONOMOUS' as const },
      ] as never,
      'me',
      { userId: 'u1', canManage: true },
    )
    expect(list.map((o) => o.id)).toEqual(['ok'])
  })

  it('lists only the agents the person owns, unless they manage agents', () => {
    const base = {
      description: null,
      enabled: true,
      isSystem: false,
      mode: 'CHAT' as const,
    }
    const agents = [
      { ...base, id: 'mine', name: 'Meu', owner: { id: 'u1' } },
      { ...base, id: 'theirs', name: 'Dela', owner: { id: 'u2' } },
      { ...base, id: 'nobody', name: 'Sem dono', owner: null },
    ] as never
    expect(
      mentionableAgents(agents, null, { userId: 'u1', canManage: false }).map(
        (o) => o.id,
      ),
    ).toEqual(['mine'])
    expect(
      mentionableAgents(agents, null, { userId: undefined, canManage: false }),
    ).toEqual([])
    expect(
      mentionableAgents(agents, null, { userId: 'u1', canManage: true }).map(
        (o) => o.id,
      ),
    ).toEqual(['mine', 'theirs', 'nobody'])
  })

  it('highlights the "@Nome" in a sent message', () => {
    const { container } = render(
      <p>
        {highlightMentions('Peça ao @Financeiro agora', [
          { name: 'Financeiro' },
        ])}
      </p>,
    )
    expect(container.querySelector('span')?.textContent).toBe('@Financeiro')
    expect(container.textContent).toBe('Peça ao @Financeiro agora')
  })
})

describe('<SteelAiComposer /> mention picker', () => {
  it('opens on "@" and filters as you type', () => {
    render(<Harness />)
    expect(screen.queryByRole('listbox')).toBeNull()
    type('@')
    expect(screen.getAllByRole('option')).toHaveLength(3)
    expect(textbox().getAttribute('aria-expanded')).toBe('true')
    type('@sup')
    expect(screen.getAllByRole('option')).toHaveLength(1)
    type('@zzz')
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('picks with Enter, inserts "@Nome " and shows a chip without sending', () => {
    const onSubmit = vi.fn()
    render(<Harness onSubmit={onSubmit} />)
    type('@')
    key('ArrowDown')
    key('Enter')
    expect(textbox().value).toBe('@Suporte ')
    expect(onSubmit).not.toHaveBeenCalled()
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(
      screen.getByRole('list', { name: 'Agentes mencionados' }),
    ).toBeTruthy()
    expect(screen.getByText('@Suporte')).toBeTruthy()
  })

  it('closes with Esc and keeps the text', () => {
    render(<Harness />)
    type('@fin')
    key('Escape')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(textbox().value).toBe('@fin')
  })

  it('removes the mention from the text when the chip is removed', () => {
    const onValue = vi.fn()
    render(<Harness initial='Peça ao @Financeiro agora' onValue={onValue} />)
    fireEvent.click(
      screen.getByRole('button', { name: 'Remover menção a Financeiro' }),
    )
    expect(onValue).toHaveBeenLastCalledWith('Peça ao agora')
    expect(
      screen.queryByRole('list', { name: 'Agentes mencionados' }),
    ).toBeNull()
  })

  it('does not offer an agent that is already mentioned', () => {
    render(<Harness initial='@Financeiro e ' />)
    type('@Financeiro e @')
    expect(screen.getAllByRole('option')).toHaveLength(2)
  })
})
