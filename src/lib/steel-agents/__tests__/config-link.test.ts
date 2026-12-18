import { describe, expect, it } from 'vitest'
import { agentConfigHref } from '../config-link'

describe('agentConfigHref', () => {
  it('opens the chat of the agent with the panel home', () => {
    expect(agentConfigHref('acme', 'ag1')).toBe('/acme/ai?agent=ag1&config=1')
  })

  it('opens a screen of the panel and keeps the template nudge', () => {
    expect(
      agentConfigHref('acme', 'ag1', { tab: 'routines', fromTemplate: true }),
    ).toBe('/acme/ai?agent=ag1&config=routines&from=template')
  })
})
