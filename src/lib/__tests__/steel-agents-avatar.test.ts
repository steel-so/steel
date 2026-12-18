import { examples, validateAvatar } from 'open-bot-avatar'
import { describe, expect, it } from 'vitest'
import {
  AVATAR_SHAPES,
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

  it('keeps every gallery shape valid with a unique id', () => {
    for (const shape of AVATAR_SHAPES) {
      expect(validateAvatar(shape).ok, shape.id).toBe(true)
    }
    const ids = AVATAR_SHAPES.map((shape) => shape.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(AVATAR_SHAPES.length).toBeGreaterThan(examples.length)
  })
})
