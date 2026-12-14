import { describe, expect, it } from 'vitest'
import {
  whatsappErrorCode,
  whatsappErrorInfo,
} from '@/src/lib/crm-campaign/whatsapp-error-code'

describe('whatsappErrorCode', () => {
  it('should read the code at the start of the stored error', () => {
    expect(whatsappErrorCode('131049: Message not delivered')).toBe('131049')
    expect(whatsappErrorCode('131026')).toBe('131026')
    expect(whatsappErrorCode(' 130472: x')).toBe('130472')
  })

  it('should return null when there is no code', () => {
    expect(whatsappErrorCode(null)).toBeNull()
    expect(whatsappErrorCode('O WhatsApp não entregou a mensagem.')).toBeNull()
    expect(whatsappErrorCode('Meta 131026')).toBeNull()
  })
})

describe('whatsappErrorInfo', () => {
  it('should explain the codes where resending is risky', () => {
    for (const code of ['131049', '131026', '130472']) {
      expect(whatsappErrorInfo(code).resendRisky).toBe(true)
    }
    expect(whatsappErrorInfo('131049').title).toMatch(/marketing/)
  })

  it('should keep unknown codes and plain messages generic', () => {
    expect(whatsappErrorInfo('999999')).toMatchObject({
      resendRisky: false,
      title: expect.stringContaining('999999'),
    })
    expect(whatsappErrorInfo(null).resendRisky).toBe(false)
  })
})
