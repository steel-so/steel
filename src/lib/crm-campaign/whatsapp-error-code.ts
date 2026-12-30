/**
 * Meta error code of a failed WhatsApp campaign message. The webhook stores
 * it as the start of `whatsappError` ("131049: text"); a send-time failure
 * may store a plain message (no code).
 */
export function whatsappErrorCode(error: string | null): string | null {
  const match = error?.match(/^\s*(\d{3,6})\b/)
  return match ? match[1] : null
}

export interface WhatsAppErrorInfo {
  /** One line, plain pt-BR. */
  title: string
  /** Sending again is likely to fail and may hurt the number's quality. */
  resendRisky: boolean
}

const KNOWN: Record<string, WhatsAppErrorInfo> = {
  '131049': {
    title: 'A Meta limitou mensagens de marketing para essa pessoa.',
    resendRisky: true,
  },
  '131026': {
    title: 'Número sem WhatsApp ou inválido.',
    resendRisky: true,
  },
  '130472': {
    title:
      'Número escolhido em um experimento da Meta, que não recebe marketing.',
    resendRisky: true,
  },
  '131048': {
    title: 'A Meta limitou os envios deste número por suspeita de spam.',
    resendRisky: true,
  },
  '131056': {
    title: 'Muitas mensagens para o mesmo contato em pouco tempo.',
    resendRisky: false,
  },
  '130429': {
    title: 'O limite de envios por segundo foi atingido.',
    resendRisky: false,
  },
  '131042': {
    title: 'A conta da Meta tem um problema de pagamento.',
    resendRisky: false,
  },
}

/** What a code means; unknown codes and plain messages stay generic. */
export function whatsappErrorInfo(code: string | null): WhatsAppErrorInfo {
  if (code && KNOWN[code]) return KNOWN[code]
  return {
    title: code
      ? `Erro ${code} da Meta (veja o detalhe de cada contato).`
      : 'Falha sem código da Meta (veja o detalhe de cada contato).',
    resendRisky: false,
  }
}

/** The provider error with its pt-BR meaning in front, when it is known. */
export function whatsappErrorText(error: string): string {
  const code = whatsappErrorCode(error)
  return code && KNOWN[code] ? `${KNOWN[code].title} (${error})` : error
}
