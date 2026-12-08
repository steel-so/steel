import { describe, expect, it } from 'vitest'
import {
  CreateWhatsAppAiMediaSchema,
  UpdateWhatsAppAiMediaSchema,
} from '../whatsapp-ai-media.schema'

describe('CreateWhatsAppAiMediaSchema', () => {
  it('should trim and accept valid text fields', () => {
    expect(
      CreateWhatsAppAiMediaSchema.parse({
        name: ' Catálogo ',
        whenToSend: ' Quando pedirem preço ',
      }),
    ).toEqual({ name: 'Catálogo', whenToSend: 'Quando pedirem preço' })
  })

  it('should reject a short name', () => {
    expect(
      CreateWhatsAppAiMediaSchema.safeParse({ name: 'a', whenToSend: 'quando' })
        .success,
    ).toBe(false)
  })
})

describe('UpdateWhatsAppAiMediaSchema', () => {
  it('should require whenToSend or active', () => {
    expect(UpdateWhatsAppAiMediaSchema.safeParse({}).success).toBe(false)
    expect(
      UpdateWhatsAppAiMediaSchema.safeParse({ active: false }).success,
    ).toBe(true)
    expect(
      UpdateWhatsAppAiMediaSchema.safeParse({ whenToSend: 'quando pedirem' })
        .success,
    ).toBe(true)
  })
})
