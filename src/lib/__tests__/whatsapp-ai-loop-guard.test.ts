import { describe, expect, it } from 'vitest'
import {
  detectAiLoop,
  type LoopGuardMessage,
} from '@/src/lib/whatsapp/ai-loop-guard'

const T0 = new Date('2026-11-30T12:00:00Z').getTime()

function msg(
  index: number,
  direction: 'IN' | 'OUT',
  text: string,
  gapSeconds = 60,
): LoopGuardMessage {
  return {
    direction,
    text,
    createdAt: new Date(T0 + index * gapSeconds * 1000),
    sentByAi: direction === 'OUT',
  }
}

describe('detectAiLoop', () => {
  it('lets a normal conversation through', () => {
    expect(
      detectAiLoop([
        msg(0, 'IN', 'Oi, quero saber o preço do plano'),
        msg(1, 'OUT', 'Olá! Qual plano te interessa?'),
        msg(2, 'IN', 'O de 500 mega'),
        msg(3, 'OUT', 'Custa R$ 99,90 por mês.'),
        msg(4, 'IN', 'Pode instalar amanhã?'),
      ]),
    ).toBeNull()
  })

  it('waits for two AI replies before judging', () => {
    expect(
      detectAiLoop([
        msg(0, 'IN', 'Sou o assistente virtual da loja'),
        msg(1, 'OUT', 'Olá!'),
        msg(2, 'IN', 'Sou o assistente virtual da loja'),
      ]),
    ).toBeNull()
  })

  it('flags a contact that declares itself automated', () => {
    expect(
      detectAiLoop([
        msg(0, 'IN', 'Oi'),
        msg(1, 'OUT', 'Olá, como posso ajudar?'),
        msg(2, 'IN', 'Olá! Sou o assistente virtual da Loja X.'),
        msg(3, 'OUT', 'Prazer! Em que posso ajudar?'),
        msg(4, 'IN', 'Sou o assistente virtual, digite 1 para suporte'),
      ]),
    ).toBe('self_declared_bot')
  })

  it('flags the contact repeating the same message', () => {
    expect(
      detectAiLoop([
        msg(0, 'IN', 'Não entendi sua mensagem.'),
        msg(1, 'OUT', 'Posso ajudar com planos.'),
        msg(2, 'IN', 'Não entendi sua mensagem!'),
        msg(3, 'OUT', 'Quer saber de internet?'),
        msg(4, 'IN', 'Não entendi sua mensagem'),
      ]),
    ).toBe('repeated_contact_messages')
  })

  it('flags our own replies repeating', () => {
    expect(
      detectAiLoop([
        msg(0, 'IN', 'a'),
        msg(1, 'OUT', 'Como posso ajudar você hoje?'),
        msg(2, 'IN', 'b c'),
        msg(3, 'OUT', 'Como posso ajudar você hoje?'),
        msg(4, 'IN', 'd e f'),
        msg(5, 'OUT', 'Como posso ajudar você hoje?'),
        msg(6, 'IN', 'g h i j'),
      ]),
    ).toBe('repeated_ai_replies')
  })

  it('flags a machine cadence of answers within seconds', () => {
    const list: LoopGuardMessage[] = []
    const words = ['um', 'dois tres', 'quatro cinco seis', 'sete', 'oito nove']
    for (let i = 0; i < 5; i += 1) {
      list.push(msg(i * 2, 'OUT', `resposta ${i} diferente ${words[i]}`, 5))
      list.push(msg(i * 2 + 1, 'IN', `pergunta ${words[i]} ${i * 7}`, 5))
    }
    list.push(msg(11, 'OUT', 'qualquer coisa nova aqui', 5))
    list.push(msg(12, 'IN', 'ok final ultima', 5))
    expect(detectAiLoop(list)).toBe('machine_cadence')
  })
})
