import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import { SteelAiHistory } from '../steel-ai-history'
import { conversation, renderSteelAi } from './steel-ai-test-utils'

vi.mock('next/navigation', () => ({
  usePathname: () => '/acme/ai/c1',
}))

describe('<SteelAiHistory />', () => {
  it('lists the archived conversations of the agent as read-only links', async () => {
    const spy = mockFetch([
      {
        match: /\/ai\/conversations\?/,
        data: [conversation({ id: 'c2', title: 'Dúvida do cliente' })],
      },
    ])
    renderSteelAi(<SteelAiHistory agentId='a1' />)
    const link = await screen.findByRole('link', { name: /Dúvida do cliente/ })
    expect(link.getAttribute('href')).toBe('/acme/ai/c2')
    const url = String(spy.mock.calls[0][0])
    expect(url).toContain('agentId=a1')
    expect(url).toContain('archived=true')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('shows an empty state', async () => {
    mockFetch([{ match: /\/ai\/conversations\?/, data: [] }])
    renderSteelAi(<SteelAiHistory agentId='a1' />)
    expect(
      await screen.findByText('Nenhuma conversa antiga com este agente.'),
    ).toBeTruthy()
  })
})
