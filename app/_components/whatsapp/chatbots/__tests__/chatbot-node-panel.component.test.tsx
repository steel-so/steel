import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ChatbotNode } from '@/src/schemas/whatsapp-chatbot.schema'
import { ChatbotNodePanel } from '../chatbot-node-panel'

const base = {
  variables: ['contact_name', 'nome'],
  teams: [{ id: 't1', name: 'Suporte' }],
  agents: [{ id: 'u1', name: 'Ana' }],
  readOnly: false,
}

describe('<ChatbotNodePanel />', () => {
  it('deletes a block, but never the start block, and hides it when read only', () => {
    const onDelete = vi.fn()
    const message: ChatbotNode = {
      id: 'm',
      type: 'message',
      position: { x: 0, y: 0 },
      data: { text: 'x' },
    }
    const { rerender } = render(
      <ChatbotNodePanel
        {...base}
        node={message}
        onChange={vi.fn()}
        onDelete={onDelete}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Excluir bloco' }))
    expect(onDelete).toHaveBeenCalled()

    rerender(
      <ChatbotNodePanel
        {...base}
        node={{ id: 's', type: 'start', position: { x: 0, y: 0 }, data: {} }}
        onChange={vi.fn()}
        onDelete={onDelete}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Excluir bloco' })).toBeNull()

    rerender(
      <ChatbotNodePanel
        {...base}
        readOnly
        node={message}
        onChange={vi.fn()}
        onDelete={onDelete}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Excluir bloco' })).toBeNull()
  })
})
