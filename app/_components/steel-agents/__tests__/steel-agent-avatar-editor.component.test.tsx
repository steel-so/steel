import { fireEvent, render, screen } from '@testing-library/react'
import { examples } from 'open-bot-avatar'
import { describe, expect, it, vi } from 'vitest'
import { SteelAgentAvatarEditor } from '../steel-agent-avatar-editor'
import { SteelAgentAvatarView } from '../steel-agent-avatar-view'

describe('SteelAgentAvatarEditor', () => {
  it('picks a shape from the gallery', () => {
    const onChange = vi.fn()
    render(<SteelAgentAvatarEditor value={{}} onChange={onChange} />)
    fireEvent.click(screen.getByRole('radio', { name: examples[0].name }))
    expect(onChange.mock.calls[0][0].definition.id).toBe(examples[0].id)
  })

  it('picks a colour as hex', () => {
    const onChange = vi.fn()
    render(<SteelAgentAvatarEditor value={{}} onChange={onChange} />)
    fireEvent.click(screen.getByRole('radio', { name: 'Verde' }))
    expect(onChange).toHaveBeenCalledWith({ color: '#22c55e' })
  })

  it('changes the size of the eyes', () => {
    const onChange = vi.fn()
    render(
      <SteelAgentAvatarEditor
        value={{ definition: examples[0] }}
        onChange={onChange}
      />,
    )
    fireEvent.click(screen.getByRole('radio', { name: 'Pequenos' }))
    expect(onChange.mock.calls[0][0].definition.eyes.scale).toBe(0.85)
  })
})

describe('SteelAgentAvatarView', () => {
  it('renders the legacy wizard config without breaking', () => {
    render(<SteelAgentAvatarView avatarConfig={{ color: 'blue' }} />)
    expect(screen.getByTestId('agent-avatar')).toBeTruthy()
  })

  it('renders the default avatar for null', () => {
    render(<SteelAgentAvatarView avatarConfig={null} />)
    expect(screen.getByTestId('agent-avatar')).toBeTruthy()
  })
})

describe('SteelAgentAvatarEditor preview', () => {
  it('offers 18 colours and the six preview states', () => {
    render(<SteelAgentAvatarEditor value={{}} onChange={vi.fn()} />)
    expect(document.querySelectorAll('input[name="avatar-color"]')).toHaveLength(
      18,
    )
    expect(
      document.querySelectorAll('input[name="avatar-preview-state"]'),
    ).toHaveLength(6)
  })

  it('changes the preview state without changing the avatar value', () => {
    const onChange = vi.fn()
    render(<SteelAgentAvatarEditor value={{}} onChange={onChange} />)
    const working = screen.getByRole('radio', { name: 'Trabalhando' })
    fireEvent.click(working)
    expect((working as HTMLInputElement).checked).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
  })
})
