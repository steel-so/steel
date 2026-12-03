import { describe, expect, it } from 'vitest'
import { formatRelative } from '../format-relative'

const NOW = Date.parse('2026-12-03T12:00:00.000Z')
const ago = (ms: number) => new Date(NOW - ms).toISOString()
const MIN = 60_000
const HOUR = 60 * MIN

describe('formatRelative', () => {
  it('says "agora" under a minute', () => {
    expect(formatRelative(ago(20_000), NOW)).toBe('agora')
  })

  it('uses minutes under an hour', () => {
    expect(formatRelative(ago(5 * MIN), NOW)).toBe('há 5 min')
  })

  it('uses hours up to two days', () => {
    expect(formatRelative(ago(3 * HOUR), NOW)).toBe('há 3 h')
  })

  it('uses days beyond that', () => {
    expect(formatRelative(ago(72 * HOUR), NOW)).toBe('há 3 d')
  })
})
