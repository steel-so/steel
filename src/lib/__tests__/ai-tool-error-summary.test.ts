import { describe, expect, it } from 'vitest'
import { MODEL_NOTE_MARK, toolErrorSummary } from '../ai/tools/tool-result'

describe('toolErrorSummary()', () => {
  it('should hide the internal repeated-call instruction from the chip', () => {
    const summary = toolErrorSummary({
      code: 'REPEATED_CALL',
      message:
        'Você já fez esta mesma consulta nesta resposta. Use o resultado anterior.',
    })

    expect(summary).toBe('Consulta repetida')
  })

  it('should not dump the Zod issues of invalid arguments', () => {
    const summary = toolErrorSummary({
      code: 'VALIDATION_ERROR',
      message: 'Argumentos inválidos: status: Opção inválida: esperado ABERTO',
    })

    expect(summary).toBe('Não consegui aplicar esse filtro; ajustando a busca')
    expect(summary).not.toContain('Opção inválida')
  })

  it('should keep other messages as they are', () => {
    const summary = toolErrorSummary({
      code: 'FORBIDDEN',
      message: 'Sem permissão',
    })

    expect(summary).toBe('Sem permissão')
  })

  it('should show the user only the part before the model note', () => {
    const summary = toolErrorSummary({
      code: 'VALIDATION_ERROR',
      message: `Escolha um horário mais tarde.${MODEL_NOTE_MARK}Use crm_campaign_save_draft com scheduledAt.`,
    })

    expect(summary).toBe('Escolha um horário mais tarde.')
    expect(summary).not.toContain('crm_campaign_save_draft')
  })
})
