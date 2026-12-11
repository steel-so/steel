import { describe, expect, it } from 'vitest'
import {
  replyAnnouncesHandoff,
  replyAnnouncesTransfer,
  replyHandsOffSilently,
} from '@/src/lib/whatsapp/ai-handoff'

describe('replyAnnouncesHandoff', () => {
  it.each([
    'Não consegui enviar a imagem diretamente. Vou transferir sua solicitação para a Viviane, que pode te ajudar com isso! Um momento.',
    'Vou transferir você para um atendente.',
    'Pronto! Já encaminhei o print do painel para a Viviane.',
    'Vou encaminhar seu pedido para o time comercial.',
    'Transferindo para a equipe de suporte, um momento.',
    'Vou repassar sua dúvida para o responsável.',
    'Estou encaminhando o print do meu painel para a Viviane agora. Qualquer dúvida, estou por aqui!',
    'Só um segundinho! Já estou enviando o print do painel novamente.',
    'Vou pegar um print aqui do nosso painel e já te mando! Um momento.',
    'Pode ser sim! Vou agendar uma demonstração para hoje. Um momento.',
    'Vou verificar isso com o time e já te falo.',
    'Vou chamar o comercial pra vc, só um segundinho.',
    'Vou ver isso pra vc. Aguarde.',
  ])('detects an announced transfer: %s', (reply) => {
    expect(replyAnnouncesHandoff(reply)).toBe(true)
  })

  it.each([
    'Boa! Vcs acompanham isso pelos relatórios?',
    'Dá pra transferir o número para a Stratus sem trocar nada.',
    'A portabilidade permite transferir a linha para a nossa operadora.',
    'Posso te mandar um print por aqui?',
    'Quer que a Viviane te mande um print pra comparar?',
    'Claro! Qual dia e horário fica melhor pra vc?',
    'Vou te explicar como funciona. Um momento de atenção: o painel é em tempo real.',
    'Um momento, deixa eu entender melhor sua dúvida?',
    'O painel mostra as chamadas em tempo real.',
    'Vou te explicar como funciona. Depois a gente vê a demonstração.',
    '',
  ])('ignores a normal answer: %s', (reply) => {
    expect(replyAnnouncesHandoff(reply)).toBe(false)
  })
})

describe('replyAnnouncesTransfer', () => {
  it.each([
    'Vou transferir você para um atendente.',
    'Te transfiro para um atendente agora.',
    'Vou passar para um atendente.',
    'Vou encaminhar seu pedido para o time comercial.',
    'Transferindo para a equipe de suporte.',
    'Já encaminhei você para o atendimento.',
    'Vou transferir você para um atendente, só um momento.',
  ])('detects: %s', (reply) => {
    expect(replyAnnouncesTransfer(reply)).toBe(true)
  })

  it.each([
    'Vou te transferir para a Viviane, só um momento.',
    'Vou passar para a Viviane, ela te chama por aqui.',
  ])('detects a name the owner prompt mentions: %s', (reply) => {
    expect(replyAnnouncesTransfer(reply, 'Quem atende é a Viviane.')).toBe(true)
    expect(replyAnnouncesTransfer(reply)).toBe(false)
  })

  it.each([
    'Vou passar para o Mercado Pago.',
    'Pode ficar tranquilo, o boleto eu mando depois, vou passar para a Viviane.',
  ])('does not trust an unknown name: %s', (reply) => {
    expect(replyAnnouncesTransfer(reply, 'Quem atende é a Viviane.')).toBe(
      reply.includes('Viviane'),
    )
  })

  it('ignores a transfer followed by another promise in the same sentence', () => {
    expect(
      replyAnnouncesTransfer(
        'Vou passar para um atendente e vou verificar o pedido.',
      ),
    ).toBe(false)
  })

  it.each([
    'A Viviane explica depois.',
    'A Viviane te chama por aqui pra combinar.',
    'Dá pra transferir o número para a Stratus sem trocar nada.',
    'Vou passar para o próximo passo.',
    'Vou passar para Plano Pro, que tem mais recursos.',
    'Vou encaminhar para Pix e te mando o QR code.',
    'Vou passar para Segunda-feira o agendamento.',
    'Vou passar para o Pix e te mando o QR code.',
    'Vou agendar uma demonstração para hoje.',
    'Vou verificar isso com o time e já te falo.',
    'Quer que eu te transfira para um atendente?',
    '',
  ])('ignores: %s', (reply) => {
    expect(replyAnnouncesTransfer(reply)).toBe(false)
  })
})

describe('replyHandsOffSilently', () => {
  it('is true with the marker, with or without text', () => {
    expect(replyHandsOffSilently('[[TRANSFERIR_ATENDENTE]]')).toBe(true)
    expect(replyHandsOffSilently('Um momento. [[TRANSFERIR_ATENDENTE]]')).toBe(
      true,
    )
  })

  it('is true when the transfer is announced without the marker', () => {
    expect(replyHandsOffSilently('Vou te transferir para um atendente.')).toBe(
      true,
    )
  })

  it('is false for a normal answer', () => {
    expect(replyHandsOffSilently('Claro! A Viviane explica depois.')).toBe(
      false,
    )
  })
})
