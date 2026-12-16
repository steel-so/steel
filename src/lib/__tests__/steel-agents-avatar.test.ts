import { examples } from 'open-bot-avatar'
import { describe, expect, it } from 'vitest'
import {
  parseAgentAvatarConfig,
  readAgentAvatarConfig,
  resolveAvatarColor,
} from '@/src/lib/steel-agents/avatar'

describe('steel agent avatar config', () => {
  it('turns a palette name into hex', () => {
    expect(resolveAvatarColor('blue')).toBe('#3b82f6')
    expect(resolveAvatarColor('#abc')).toBe('#abc')
    expect(resolveAvatarColor('red-ish')).toBeNull()
  })

  it('accepts the legacy wizard config and normalizes it', () => {
    expect(parseAgentAvatarConfig({ color: 'rose' })).toEqual({
      ok: true,
      value: { color: '#f43f5e' },
    })
  })

  it('accepts a definition of the library', () => {
    const result = parseAgentAvatarConfig({
      color: '#3b82f6',
      definition: examples[0],
    })
    expect(result.ok).toBe(true)
  })

  it('rejects unknown fields and invalid geometry', () => {
    expect(parseAgentAvatarConfig({ shape: 'round' }).ok).toBe(false)
    expect(parseAgentAvatarConfig({ definition: { version: 1 } }).ok).toBe(
      false,
    )
    expect(parseAgentAvatarConfig({ color: 'url(x)' }).ok).toBe(false)
    expect(parseAgentAvatarConfig([]).ok).toBe(false)
  })

  it('reads a broken config without throwing', () => {
    expect(readAgentAvatarConfig({ color: 'blue', extra: 1 })).toEqual({
      color: '#3b82f6',
    })
    expect(readAgentAvatarConfig(null)).toEqual({})
  })
})
