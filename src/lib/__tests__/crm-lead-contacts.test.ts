import { describe, expect, it } from 'vitest'
import { contactKeys, phoneVariants } from '@/src/lib/crm-lead-contacts'

describe('phoneVariants()', () => {
  it('adds and strips the 55 country code', () => {
    expect(phoneVariants('(11) 99999-0000')).toEqual([
      '5511999990000',
      '11999990000',
    ])
    expect(phoneVariants('+55 11 99999-0000')).toEqual([
      '5511999990000',
      '11999990000',
    ])
  })

  it('keeps a number of an unknown shape as is and drops an empty one', () => {
    expect(phoneVariants('12345')).toEqual(['12345'])
    expect(phoneVariants('abc')).toEqual([])
  })
})

describe('contactKeys()', () => {
  it('lowercases e-mails and dedupes e-mails and phone variants', () => {
    expect(
      contactKeys(
        [' Jane@Acme.com ', 'jane@acme.com', ''],
        ['11999990000', '5511999990000'],
      ),
    ).toEqual({
      emails: ['jane@acme.com'],
      phones: ['5511999990000', '11999990000'],
    })
  })
})
