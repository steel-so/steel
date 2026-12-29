import { describe, expect, it } from 'vitest'
import { mentionableAgents } from '../steel-ai-mention-picker'

describe('mention helpers', () => {
  it('keeps out the system agent, the chat agent and paused agents', () => {
    const base = {
      description: null,
      enabled: true,
      isSystem: false,
      mode: 'CHAT' as const,
    }
    const list = mentionableAgents(
      [
        { ...base, id: 'ok', name: 'Ok' },
        { ...base, id: 'sys', name: 'Steel AI', isSystem: true },
        { ...base, id: 'me', name: 'Eu' },
        { ...base, id: 'off', name: 'Pausado', enabled: false },
        { ...base, id: 'auto', name: 'Rotina', mode: 'AUTONOMOUS' as const },
      ] as never,
      'me',
      { userId: 'u1', canManage: true },
    )
    expect(list.map((o) => o.id)).toEqual(['ok'])
  })

  it('lists only the agents the person owns, unless they manage agents', () => {
    const base = {
      description: null,
      enabled: true,
      isSystem: false,
      mode: 'CHAT' as const,
    }
    const agents = [
      { ...base, id: 'mine', name: 'Meu', owner: { id: 'u1' } },
      { ...base, id: 'theirs', name: 'Dela', owner: { id: 'u2' } },
      { ...base, id: 'nobody', name: 'Sem dono', owner: null },
    ] as never
    expect(
      mentionableAgents(agents, null, { userId: 'u1', canManage: false }).map(
        (o) => o.id,
      ),
    ).toEqual(['mine'])
    expect(
      mentionableAgents(agents, null, { userId: undefined, canManage: false }),
    ).toEqual([])
    expect(
      mentionableAgents(agents, null, { userId: 'u1', canManage: true }).map(
        (o) => o.id,
      ),
    ).toEqual(['mine', 'theirs', 'nobody'])
  })
})
