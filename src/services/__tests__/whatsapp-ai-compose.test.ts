import { describe, expect, it } from 'vitest'
import {
  composeWhatsAppAiSystemPrompt,
  promptCitesHandoffMarker,
  WHATSAPP_AI_HANDOFF_MARKER,
} from '../whatsapp-ai-reply.service'

const WITH_MARKER = `Seja breve. Para falar com humano use ${WHATSAPP_AI_HANDOFF_MARKER}.`
const WITHOUT_MARKER = 'Seja breve.'
const LABEL = 'Instrução para esta resposta (o cliente clicou num botão):'

describe('composeWhatsAppAiSystemPrompt', () => {
  it('should add no platform text when the prompt cites the marker', () => {
    expect(composeWhatsAppAiSystemPrompt({ systemPrompt: WITH_MARKER })).toBe(
      WITH_MARKER,
    )
  })

  it('should concatenate the button instruction right after the prompt', () => {
    const system = composeWhatsAppAiSystemPrompt({
      systemPrompt: WITH_MARKER,
      instruction: 'Ofereça o plano Pro',
    })
    expect(system).toBe(`${WITH_MARKER}\n\nOfereça o plano Pro`)
    expect(system).not.toContain(LABEL)
    expect(system).not.toContain('Contexto da conversa')
  })

  it('should keep tools, media, limits, knowledge and campaign sections', () => {
    const system = composeWhatsAppAiSystemPrompt({
      systemPrompt: WITH_MARKER,
      instruction: 'Instr',
      zapToolsSection: '\n\nZAP',
      mediaSection: '\n\nMEDIA',
      limitsSection: '\n\nLIMITS',
      knowledgeBaseSection: '\n\nKB',
      campaignSection: '\n\nCAMP',
    })
    expect(system).toBe(
      `${WITH_MARKER}\n\nInstr\n\nZAP\n\nMEDIA\n\nLIMITS\n\nKB\n\nCAMP`,
    )
  })

  it('should keep the internal instructions and label without the marker', () => {
    const system = composeWhatsAppAiSystemPrompt({
      systemPrompt: WITHOUT_MARKER,
      instruction: 'Ofereça o plano Pro',
      zapToolsSection: '\n\nZAP',
      knowledgeBaseSection: '\n\nKB',
    })
    expect(
      system.startsWith(`${WITHOUT_MARKER}\n\nZAP\n\nSe o cliente pedir`),
    ).toBe(true)
    expect(system).toContain(WHATSAPP_AI_HANDOFF_MARKER)
    expect(system).toContain('Contexto da conversa')
    expect(system.endsWith(`\n\n${LABEL} Ofereça o plano Pro`)).toBe(true)
  })

  it('should compose the eval-runner shape (no instruction) like production', () => {
    const noMarker = composeWhatsAppAiSystemPrompt({
      systemPrompt: WITHOUT_MARKER,
      knowledgeBaseSection: '\n\nKB',
    })
    expect(noMarker).toContain('Se o cliente pedir')
    expect(noMarker.endsWith('\n\nKB')).toBe(true)
    expect(noMarker).toContain('Contexto da conversa')
    expect(
      composeWhatsAppAiSystemPrompt({
        systemPrompt: WITH_MARKER,
        knowledgeBaseSection: '\n\nKB',
      }),
    ).toBe(`${WITH_MARKER}\n\nKB`)
  })
})

describe('promptCitesHandoffMarker', () => {
  it('should detect the marker only when present', () => {
    expect(promptCitesHandoffMarker(WITH_MARKER)).toBe(true)
    expect(promptCitesHandoffMarker(WITHOUT_MARKER)).toBe(false)
  })
})
