import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { SteelAiChatStarters } from '../steel-ai-chat-starters'
import { steelAiStartersFor } from '../steel-ai-starters'
import { capabilities } from './steel-ai-test-utils'

const modules = capabilities().modules
const [first] = steelAiStartersFor(modules, true)

describe('<SteelAiChatStarters />', () => {
  it('keeps the starter mode when the agent has no fixed mode', () => {
    const onPick = vi.fn()
    render(
      <SteelAiChatStarters
        modules={modules}
        agentModeEnabled
        onPick={onPick}
      />,
    )
    fireEvent.click(
      screen.getByRole('button', { name: new RegExp(first.label) }),
    )
    expect(onPick).toHaveBeenCalledWith(first.prompt, first.mode)
  })

  it('sends the agent mode and never Build when the agent is Ask only', () => {
    const onPick = vi.fn()
    render(
      <SteelAiChatStarters
        modules={modules}
        agentModeEnabled
        agentMode='EXPLORE'
        onPick={onPick}
      />,
    )
    expect(screen.queryByText(/· Build/)).toBeNull()
    for (const button of screen.getAllByRole('button')) fireEvent.click(button)
    expect(onPick).toHaveBeenCalled()
    for (const [, mode] of onPick.mock.calls) expect(mode).toBe('EXPLORE')
  })

  it('falls back from Autopilot when the workspace switched it off', () => {
    const onPick = vi.fn()
    render(
      <SteelAiChatStarters
        modules={modules}
        agentModeEnabled
        agentMode='AUTOPILOT'
        switches={{ agentModeEnabled: true, autopilotEnabled: false }}
        onPick={onPick}
      />,
    )
    for (const button of screen.getAllByRole('button')) fireEvent.click(button)
    expect(onPick).toHaveBeenCalled()
    for (const [, mode] of onPick.mock.calls) expect(mode).toBe('AGENT')
  })
})
