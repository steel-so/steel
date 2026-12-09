import { describe, expect, it } from 'vitest'
import { noteExcerpt } from '@/src/lib/crm-note-excerpt'

describe('noteExcerpt', () => {
  it('returns the first non-empty line', () => {
    expect(noteExcerpt('\n  \n  Ligar amanhã  \nsegunda linha')).toBe(
      'Ligar amanhã',
    )
  })

  it('strips html tags and splits on block ends', () => {
    expect(noteExcerpt('<p>Primeira</p><p>Segunda</p>')).toBe('Primeira')
  })

  it('truncates long lines with an ellipsis', () => {
    const result = noteExcerpt('a'.repeat(300)) as string
    expect(result.length).toBe(120)
    expect(result.endsWith('…')).toBe(true)
  })

  it('returns null for empty bodies', () => {
    expect(noteExcerpt(null)).toBeNull()
    expect(noteExcerpt(undefined)).toBeNull()
    expect(noteExcerpt('  <p> </p> ')).toBeNull()
  })
})
