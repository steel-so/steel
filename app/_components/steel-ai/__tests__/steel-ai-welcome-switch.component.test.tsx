import { fireEvent, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import { SteelAiWelcome } from '../steel-ai-welcome'
import {
  capabilities,
  renderSteelAi,
  withSteelAi,
} from './steel-ai-test-utils'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/ai',
}))

afterEach(() => {
  window.sessionStorage.clear()
})

function agent(id: string, name: string) {
  return { id, name, description: null, avatarConfig: null }
}

describe('<SteelAiWelcome /> switching agents', () => {
  it('follows ?agent= without a reload and drops the old draft', async () => {
    mockFetch([
      { match: '/ai/capabilities', data: capabilities() },
      { match: /\/agents\/a1$/, data: agent('a1', 'Atendente') },
      { match: /\/agents\/a2$/, data: agent('a2', 'Vendedor') },
    ])
    const view = renderSteelAi(<SteelAiWelcome key='a1' search='agent=a1' />)
    expect(
      await screen.findByRole('heading', { name: 'Atendente' }),
    ).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Mensagem para o Atendente'), {
      target: { value: 'rascunho' },
    })

    // The page keys the welcome by the agent of the URL.
    view.rerender(withSteelAi(<SteelAiWelcome key='a2' search='agent=a2' />))
    expect(
      await screen.findByRole('heading', { name: 'Vendedor' }),
    ).toBeTruthy()
    const box = screen.getByLabelText('Mensagem para o Vendedor')
    expect((box as HTMLTextAreaElement).value).toBe('')
  })

  it('follows a search change even when the instance is reused', async () => {
    mockFetch([
      { match: '/ai/capabilities', data: capabilities() },
      { match: /\/agents\/a1$/, data: agent('a1', 'Atendente') },
      { match: /\/agents\/a2$/, data: agent('a2', 'Vendedor') },
    ])
    const view = renderSteelAi(<SteelAiWelcome search='agent=a1' />)
    expect(
      await screen.findByRole('heading', { name: 'Atendente' }),
    ).toBeTruthy()
    view.rerender(withSteelAi(<SteelAiWelcome search='agent=a2' />))
    expect(
      await screen.findByRole('heading', { name: 'Vendedor' }),
    ).toBeTruthy()
  })
})

describe('<SteelAiWelcome /> fast switching', () => {
  it('ends on the last agent after seven quick alternations', async () => {
    mockFetch([
      { match: '/ai/capabilities', data: capabilities() },
      { match: /\/agents\/a1$/, data: agent('a1', 'Atendente') },
      { match: /\/agents\/a2$/, data: agent('a2', 'Vendedor') },
    ])
    const ids = ['a1', 'a2', 'a1', 'a2', 'a1', 'a2', 'a1']
    const view = renderSteelAi(<SteelAiWelcome key='a2' search='agent=a2' />)
    for (const id of ids) {
      view.rerender(
        withSteelAi(<SteelAiWelcome key={id} search={`agent=${id}`} />),
      )
    }
    expect(
      await screen.findByRole('heading', { name: 'Atendente' }),
    ).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Vendedor' })).toBeNull()
  })

  it('follows the search prop without any key or effect lag', async () => {
    mockFetch([
      { match: '/ai/capabilities', data: capabilities() },
      { match: /\/agents\/a1$/, data: agent('a1', 'Atendente') },
      { match: /\/agents\/a2$/, data: agent('a2', 'Vendedor') },
    ])
    const view = renderSteelAi(<SteelAiWelcome search='agent=a1' />)
    for (const id of ['a2', 'a1', 'a2', 'a1', 'a2']) {
      view.rerender(withSteelAi(<SteelAiWelcome search={`agent=${id}`} />))
    }
    expect(
      await screen.findByRole('heading', { name: 'Vendedor' }),
    ).toBeTruthy()
  })
})
