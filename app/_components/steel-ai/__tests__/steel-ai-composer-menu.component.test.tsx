import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SteelAiComposerMenu } from '../steel-ai-composer-menu'

function open() {
  fireEvent.click(screen.getByRole('button', { name: 'Mais opções' }))
}

describe('<SteelAiComposerMenu />', () => {
  it('lists only "Anexar arquivos" and "Novo chat"', async () => {
    render(<SteelAiComposerMenu onAttach={vi.fn()} onNewChat={vi.fn()} />)
    open()
    const items = await screen.findAllByRole('menuitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'Anexar arquivos',
      'Novo chat',
    ])
  })

  it('runs the picked action', async () => {
    const onAttach = vi.fn()
    const onNewChat = vi.fn()
    render(<SteelAiComposerMenu onAttach={onAttach} onNewChat={onNewChat} />)
    open()
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Novo chat' }))
    await waitFor(() => expect(onNewChat).toHaveBeenCalledTimes(1))
    expect(onAttach).not.toHaveBeenCalled()
  })

  it('leaves out an action without handler and renders nothing without any', async () => {
    const { container, rerender } = render(
      <SteelAiComposerMenu onAttach={vi.fn()} />,
    )
    open()
    expect(await screen.findAllByRole('menuitem')).toHaveLength(1)
    rerender(<SteelAiComposerMenu />)
    expect(container.querySelector('button')).toBeNull()
  })

  it('does not open while disabled', () => {
    render(<SteelAiComposerMenu onAttach={vi.fn()} disabled />)
    expect(
      (screen.getByRole('button', { name: 'Mais opções' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
  })
})
