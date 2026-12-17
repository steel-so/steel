import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import { SteelAiChat } from '../steel-ai-chat'
import {
  capabilities,
  conversation,
  renderSteelAi,
  withSteelAi,
} from './steel-ai-test-utils'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/ai/c1',
}))

afterEach(() => {
  window.sessionStorage.clear()
})

describe('<SteelAiChat /> switching conversations', () => {
  it('drops the draft of the previous conversation', async () => {
    mockFetch([
      { match: '/ai/capabilities', data: capabilities() },
      { match: /\/conversations\/c\d\/messages$/, data: [] },
      {
        match: /\/conversations\/c1$/,
        data: conversation({ id: 'c1', title: 'Primeira' }),
      },
      {
        match: /\/conversations\/c2$/,
        data: conversation({ id: 'c2', title: 'Segunda' }),
      },
      { match: /\/ai\/conversations(\?|$)/, data: [] },
    ])
    const view = renderSteelAi(<SteelAiChat conversationId='c1' />)
    const box = await screen.findByLabelText('Mensagem para o Steel AI')
    fireEvent.change(box, { target: { value: 'rascunho do primeiro' } })
    expect((box as HTMLTextAreaElement).value).toBe('rascunho do primeiro')

    view.rerender(withSteelAi(<SteelAiChat conversationId='c2' />))
    await waitFor(() => {
      const next = screen.getByLabelText('Mensagem para o Steel AI')
      expect((next as HTMLTextAreaElement).value).toBe('')
    })
  })
})
