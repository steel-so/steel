import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mockFetch } from '@/src/__tests__/component-utils'
import { SteelAiChat } from '../steel-ai-chat'
import { allowedSteelAiMode, SteelAiModeSwitch } from '../steel-ai-mode-switch'
import {
  capabilities,
  conversation,
  renderSteelAi,
} from './steel-ai-test-utils'

const notify = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/notify', () => ({ notify }))

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/acme/ai/c1',
}))

afterEach(() => {
  window.sessionStorage.clear()
  notify.error.mockClear()
  push.mockClear()
})

describe('<SteelAiModeSwitch /> — Autopilot', () => {
  it('locks Autopilot with the reason when the workspace did not enable it', async () => {
    const onChange = vi.fn()
    renderSteelAi(
      <SteelAiModeSwitch
        value='AGENT'
        onChange={onChange}
        agentModeEnabled
        autopilotEnabled={false}
      />,
    )
    const autopilot = screen.getByRole('button', { name: /^Autopilot$/ })
    expect((autopilot as HTMLButtonElement).disabled).toBe(true)
    expect(
      screen
        .getByRole('button', { name: /^Build$/ })
        .getAttribute('aria-pressed'),
    ).toBe('true')
    fireEvent.focus(autopilot.parentElement as HTMLElement)
    expect(await screen.findByText(/O Autopilot está desligado/)).toBeTruthy()
  })

  it('falls back to the closest allowed mode', () => {
    const on = { agentModeEnabled: true, autopilotEnabled: true }
    expect(allowedSteelAiMode('AUTOPILOT', null)).toBe('AUTOPILOT')
    expect(allowedSteelAiMode('AUTOPILOT', on)).toBe('AUTOPILOT')
    expect(
      allowedSteelAiMode('AUTOPILOT', { ...on, autopilotEnabled: false }),
    ).toBe('AGENT')
    expect(
      allowedSteelAiMode('AUTOPILOT', {
        agentModeEnabled: false,
        autopilotEnabled: false,
      }),
    ).toBe('EXPLORE')
    expect(
      allowedSteelAiMode('AGENT', { ...on, agentModeEnabled: false }),
    ).toBe('EXPLORE')
  })
})

describe('<SteelAiChat /> — Steel AI 2', () => {
  it('falls back to Build when Autopilot is off for the workspace', async () => {
    mockFetch([
      { match: '/ai/capabilities', data: capabilities() },
      { match: /\/conversations\/c1\/messages$/, data: [] },
      {
        match: /\/conversations\/c1$/,
        data: conversation({ mode: 'AUTOPILOT' }),
      },
    ])
    renderSteelAi(<SteelAiChat conversationId='c1' />)
    await waitFor(() =>
      expect(
        screen
          .getByRole('button', { name: /^Build$/ })
          .getAttribute('aria-pressed'),
      ).toBe('true'),
    )
    expect(screen.queryByText(/Autopilot ligado/)).toBeNull()
  })

  it('explains and blocks the composer when the AI is switched off', async () => {
    mockFetch([
      { match: '/ai/capabilities', data: capabilities({ aiEnabled: false }) },
      { match: /\/conversations\/c1\/messages$/, data: [] },
      { match: /\/conversations\/c1$/, data: conversation() },
    ])
    renderSteelAi(<SteelAiChat conversationId='c1' />)
    expect(await screen.findByText(/O Steel AI está desligado/)).toBeTruthy()
    expect(
      (screen.getByLabelText('Mensagem para o Steel AI') as HTMLTextAreaElement)
        .disabled,
    ).toBe(true)
  })
})
