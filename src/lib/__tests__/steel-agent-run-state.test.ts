import { describe, expect, it } from 'vitest'
import {
  newRunState,
  parseRunState,
  RUN_STATE_VERSION,
  serializeRunState,
  unansweredCalls,
} from '../steel-agents/run-state'

describe('steel agent run state', () => {
  it('should survive text Postgres refuses in JSON', () => {
    const state = newRunState([
      { role: 'tool', toolCallId: 'c', name: 't', content: 'a\0b\ud83d' },
    ])
    const [message] = parseRunState(serializeRunState(state))?.messages ?? []
    expect(message.content).toBe('ab\ufffd')
  })

  it('should read the state of the release before the version as paused', () => {
    const old = { messages: [], round: 2, pendingActionIds: ['a'] }
    expect(parseRunState(old)).toMatchObject({ round: 2, paused: true })
    expect(parseRunState(serializeRunState(newRunState([])))?.paused).toBe(
      false,
    )
  })

  it('should refuse a state newer than it knows', () => {
    expect(parseRunState({ v: RUN_STATE_VERSION + 1 })).toBeNull()
  })

  it('should list the calls the model still has no answer for', () => {
    const call = (id: string) => ({ id, name: 't', arguments: {} })
    const asked = {
      role: 'assistant' as const,
      content: '',
      toolCalls: [call('a'), call('b')],
    }
    const answer = {
      role: 'tool' as const,
      toolCallId: 'a',
      name: 't',
      content: '',
    }
    expect(unansweredCalls([asked, answer]).map((c) => c.id)).toEqual(['b'])
    expect(
      unansweredCalls([asked, answer, { ...asked, toolCalls: [] }]),
    ).toEqual([])
    expect(unansweredCalls([])).toEqual([])
  })
})
