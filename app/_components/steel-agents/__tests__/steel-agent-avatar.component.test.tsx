import { render, screen } from '@testing-library/react'
import { getExample } from 'open-bot-avatar'
import { describe, expect, it } from 'vitest'
import { AgentAvatar } from '../steel-agent-avatar'

describe('AgentAvatar', () => {
  it('renders an svg from a valid config', () => {
    render(<AgentAvatar config={getExample('mug')} />)
    expect(
      screen.getByTestId('agent-avatar').querySelector('svg'),
    ).not.toBeNull()
  })

  it('applies the requested size to the wrapper and the svg', () => {
    render(<AgentAvatar config={getExample('mug')} size={64} />)
    const el = screen.getByTestId('agent-avatar')
    expect(el.style.width).toBe('64px')
    expect(el.style.height).toBe('64px')
    expect(el.querySelector('svg')?.getAttribute('width')).toBe('64')
  })

  it('uses the given color in the rendered markup', () => {
    render(<AgentAvatar config={getExample('mug')} color='#1fbf68' />)
    expect(
      screen.getByTestId('agent-avatar').innerHTML.toLowerCase(),
    ).toContain('#1fbf68')
  })

  it('falls back to the default avatar when the config is invalid', () => {
    render(<AgentAvatar config={{ version: 99, nope: true }} />)
    expect(
      screen.getByTestId('agent-avatar').querySelector('svg'),
    ).not.toBeNull()
  })

  it('falls back to the default avatar when there is no config', () => {
    render(<AgentAvatar />)
    expect(
      screen.getByTestId('agent-avatar').querySelector('svg'),
    ).not.toBeNull()
  })

  it('is decorative when the label is empty', () => {
    render(<AgentAvatar label='' />)
    const el = screen.getByTestId('agent-avatar')
    expect(el.getAttribute('aria-hidden')).toBe('true')
    expect(el.getAttribute('role')).toBeNull()
    expect(el.getAttribute('aria-label')).toBeNull()
  })
})
