import { describe, expect, it, vi } from 'vitest'
import SettingsAgentsPage from '../page'

vi.mock('next/navigation', () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect:${to}`)
  }),
}))

describe('Settings > Agentes', () => {
  it('sends to the agents of the Steel AI area', async () => {
    await expect(
      SettingsAgentsPage({
        params: Promise.resolve({ 'workspace-slug': 'acme' }),
      }),
    ).rejects.toThrow('redirect:/acme/ai/agentes')
  })
})
