import { act, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { ShortcutsProvider, useShortcut } from '../shortcuts-provider'

function Bind({
  id,
  handler,
  enabled,
  inDialog = false,
}: {
  id: string
  handler: (e: KeyboardEvent, keys: string) => unknown
  enabled?: boolean
  inDialog?: boolean
}) {
  const ref = useRef<HTMLSpanElement | null>(null)
  useShortcut(id, handler, { enabled, ref })
  return inDialog ? (
    <div role='dialog'>
      <span ref={ref} />
    </div>
  ) : (
    <span ref={ref} />
  )
}

function press(key: string, init: KeyboardEventInit = {}, target?: Element) {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  })
  act(() => {
    ;(target ?? window).dispatchEvent(event)
  })
  return event
}

describe('ShortcutsProvider', () => {
  it('never fires single keys while typing, but lets Ctrl+K through', () => {
    const single = vi.fn()
    const search = vi.fn()
    render(
      <ShortcutsProvider>
        <Bind id='list.new' handler={single} />
        <Bind id='global.search' handler={search} />
        <input aria-label='campo' />
        <div contentEditable data-slate-editor suppressContentEditableWarning>
          texto
        </div>
      </ShortcutsProvider>,
    )
    const input = screen.getByLabelText('campo')
    press('n', {}, input)
    expect(single).not.toHaveBeenCalled()
    press('k', { ctrlKey: true }, input)
    expect(search).toHaveBeenCalledTimes(1)

    // Inside the rich editor Ctrl+K is the editor's "link".
    const editor = document.querySelector('[data-slate-editor]') as Element
    press('k', { ctrlKey: true }, editor)
    expect(search).toHaveBeenCalledTimes(1)
  })

  it('ignores keys a component already handled and IME composition', () => {
    const handler = vi.fn()
    render(
      <ShortcutsProvider>
        <Bind id='list.new' handler={handler} />
      </ShortcutsProvider>,
    )
    const event = new KeyboardEvent('keydown', {
      key: 'n',
      bubbles: true,
      cancelable: true,
    })
    event.preventDefault()
    act(() => {
      window.dispatchEvent(event)
    })
    press('n', { isComposing: true })
    press('Shift', { shiftKey: true })
    expect(handler).not.toHaveBeenCalled()
  })

  it('traps keys while a dialog is open, except the dialog’s own', () => {
    const outside = vi.fn()
    const inside = vi.fn()
    render(
      <ShortcutsProvider>
        <Bind id='list.new' handler={outside} />
        <Bind id='list.next' handler={inside} inDialog />
      </ShortcutsProvider>,
    )
    press('n')
    press('j')
    expect(outside).not.toHaveBeenCalled()
    expect(inside).toHaveBeenCalledTimes(1)
  })

  it('skips disabled bindings and honors the single-key preference', () => {
    const disabled = vi.fn()
    const single = vi.fn()
    const arrow = vi.fn()
    render(
      <ShortcutsProvider singleKeyEnabled={false}>
        <Bind id='list.new' handler={disabled} enabled={false} />
        <Bind id='list.toggle-select' handler={single} />
        <Bind id='list.next' handler={arrow} />
      </ShortcutsProvider>,
    )
    press('n')
    press('x')
    press('j')
    press('ArrowDown')
    expect(disabled).not.toHaveBeenCalled()
    expect(single).not.toHaveBeenCalled()
    expect(arrow).toHaveBeenCalledTimes(1)
  })
})
