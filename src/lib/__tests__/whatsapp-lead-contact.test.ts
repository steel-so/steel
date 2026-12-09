import { describe, expect, it } from 'vitest'
import { contactAttemptDetail } from '@/src/lib/whatsapp/lead-contact'

describe('contactAttemptDetail', () => {
  it('shows the block reason after "Bloqueada"', () => {
    expect(
      contactAttemptDetail({
        outcome: 'ATTEMPTED',
        note: 'Bloqueada: contato bloqueado',
      }),
    ).toBe('Bloqueada: contato bloqueado')
  })

  it('keeps the bare label when the note has no reason', () => {
    expect(
      contactAttemptDetail({ outcome: 'ATTEMPTED', note: 'Bloqueada' }),
    ).toBe('Bloqueada')
  })
})
