import { fireEvent, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  formatUnread,
  SteelAiPinnedRail,
  type SteelAiPinnedRailItem,
} from '../steel-ai-pinned-rail'
import { renderSteelAi } from './steel-ai-test-utils'

const ITEMS: SteelAiPinnedRailItem[] = [
  {
    agentId: 'a1',
    name: 'Atendente',
    href: '/acme/ai?agent=a1',
    avatarConfig: { color: 'blue' },
    unreadCount: 3,
  },
  {
    agentId: 'a2',
    name: 'Redator',
    href: '/acme/ai?agent=a2',
    avatarConfig: null,
  },
]

describe('formatUnread()', () => {
  it('caps the count at 99+', () => {
    expect(formatUnread(3)).toBe('3')
    expect(formatUnread(99)).toBe('99')
    expect(formatUnread(100)).toBe('99+')
  })
})

describe('<SteelAiPinnedRail />', () => {
  it('draws nothing when no agent is pinned', () => {
    renderSteelAi(<SteelAiPinnedRail items={[]} activeAgentId={null} />)
    expect(screen.queryByLabelText('Agentes fixados')).toBeNull()
  })

  it('starts collapsed: links by name, no visible names, unread badge', () => {
    renderSteelAi(<SteelAiPinnedRail items={ITEMS} activeAgentId={null} />)
    const toggle = screen.getByRole('button', { name: 'Expandir fixados' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('link', { name: 'Redator' })).toHaveAttribute(
      'href',
      '/acme/ai?agent=a2',
    )
    expect(
      screen.getByRole('link', { name: 'Atendente, 3 não lidas' }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Atendente')).toBeNull()
    expect(screen.getAllByTestId('unread-badge')).toHaveLength(1)
  })

  it('expands to show the names', () => {
    renderSteelAi(<SteelAiPinnedRail items={ITEMS} activeAgentId={null} />)
    fireEvent.click(screen.getByRole('button', { name: 'Expandir fixados' }))
    expect(screen.getByText('Atendente')).toBeInTheDocument()
    expect(screen.getByText('Redator')).toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: 'Recolher fixados' })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
  })

  it('marks the agent in focus and reports navigation', () => {
    const onNavigate = vi.fn()
    renderSteelAi(
      <SteelAiPinnedRail
        items={ITEMS}
        activeAgentId='a2'
        onNavigate={onNavigate}
      />,
    )
    const link = screen.getByRole('link', { name: 'Redator' })
    expect(link).toHaveAttribute('aria-current', 'true')
    fireEvent.click(link)
    expect(onNavigate).toHaveBeenCalledWith('a2')
  })
})
