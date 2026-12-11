import { describe, expect, it } from 'vitest'
import {
  handoffMessageText,
  WHATSAPP_AI_HANDOFF_MARKER as M,
} from '../whatsapp-ai-reply.service'

describe('handoffMessageText', () => {
  it('strips the marker from a single paragraph', () => {
    expect(handoffMessageText(`Claro! A Viviane te chama. ${M}`)).toBe(
      'Claro! A Viviane te chama.',
    )
  })

  it('keeps only the paragraph with the marker when there are two', () => {
    expect(
      handoffMessageText(
        `A Viviane pode explicar tudo direitinho.\n\nClaro! A Viviane te chama por aqui. ${M}`,
      ),
    ).toBe('Claro! A Viviane te chama por aqui.')
  })

  it('keeps only the marker paragraph when it comes first and text follows', () => {
    expect(
      handoffMessageText(`Vou te transferir. ${M}\n\nAguarde um instante.`),
    ).toBe('Vou te transferir.')
  })

  it('leaves a reply without the marker unchanged', () => {
    expect(handoffMessageText('Um.\n\nDois.')).toBe('Um.\n\nDois.')
  })

  it('returns empty when only the marker is present', () => {
    expect(handoffMessageText(M)).toBe('')
  })

  it('splits paragraphs written with CRLF line endings', () => {
    expect(handoffMessageText(`Intro.\r\n\r\nClaro! ${M}`)).toBe('Claro!')
  })
})
