import { describe, expect, it } from 'vitest'
import {
  isTrustedNewsletterEmail,
  requiresNewsletterConfirmation,
} from '@/src/lib/newsletter/confirmation-policy'

describe('newsletter confirmation policy', () => {
  it.each(['ana@stratustelecom.com.br', ' Ana@StratusTelecom.com.br '])(
    'should trust %s',
    (email) => {
      expect(isTrustedNewsletterEmail(email)).toBe(true)
      expect(requiresNewsletterConfirmation(email)).toBe(false)
    },
  )

  it.each([
    'ana@gmail.com',
    'ana@mail.stratustelecom.com.br',
    'ana@evilstratustelecom.com.br',
    'ana@stratustelecom.com.br.evil.com',
    'stratustelecom.com.br',
  ])('should require confirmation for %s', (email) => {
    expect(requiresNewsletterConfirmation(email)).toBe(true)
  })
})
