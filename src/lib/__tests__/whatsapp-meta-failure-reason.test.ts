import { describe, expect, it } from 'vitest'
import {
  explainSendFailure,
  metaFailureReason,
} from '@/src/lib/whatsapp/failure-reason'

describe('metaFailureReason()', () => {
  it('keeps the details Meta sends with a generic title', () => {
    const reason = metaFailureReason([
      {
        code: 131053,
        title: 'Media upload error',
        message: 'Media upload error',
        error_data: { details: 'on processing it is of type x' },
      },
    ])
    expect(reason).toBe(
      '131053: Media upload error (on processing it is of type x)',
    )
    expect(explainSendFailure(reason).title).toBe(
      'A Meta não aceitou o arquivo enviado.',
    )
  })

  it.each([
    [undefined, null],
    [[], null],
    [[{ code: 131026 }], '131026'],
    [[{ title: 'Undeliverable' }], 'Undeliverable'],
    [
      [{ code: 1, message: 'same', error_data: { details: 'same' } }],
      '1: same',
    ],
  ])('formats %j', (errors, expected) => {
    expect(metaFailureReason(errors)).toBe(expected)
  })
})
