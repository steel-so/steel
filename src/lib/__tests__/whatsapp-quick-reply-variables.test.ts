import { describe, expect, it } from 'vitest'
import { renderQuickReplyBody } from '@/src/lib/whatsapp/template-variables'

const context = { contactName: 'Maria', userName: 'João' }

describe('renderQuickReplyBody', () => {
  it('substitui tokens com chaves simples', () => {
    expect(renderQuickReplyBody('Olá {nome_cliente}!', context)).toBe(
      'Olá Maria!',
    )
  })

  it('aceita chaves duplas e apelidos como {{nome}}', () => {
    expect(
      renderQuickReplyBody('Olá {{nome}}, aqui é {{nome_usuario}}.', context),
    ).toBe('Olá Maria, aqui é João.')
  })

  it('mantém variáveis desconhecidas e numeradas como estão', () => {
    expect(renderQuickReplyBody('{{1}} e {{foo}}', context)).toBe(
      '{{1}} e {{foo}}',
    )
  })
})
