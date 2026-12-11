import { WHATSAPP_AI_HANDOFF_MARKER } from '@/src/lib/whatsapp/ai-compose'

/**
 * Safety net for the AI hand-off. The model is told to include the marker
 * `[[TRANSFERIR_ATENDENTE]]` when a person must take over, but cheaper models
 * often only *say* it ("Vou transferir sua solicitação para a Viviane") and
 * forget the marker — the customer is told a person is coming and nobody is
 * notified. A reply that announces the transfer counts as one.
 *
 * It also catches a promise to send media or to do something the AI cannot
 * (schedule, book, check), and a promise that ends in "um momento".
 *
 * Deliberately narrow: it needs a transfer verb followed by "para <someone>"
 * in the same sentence, and ignores number/line porting ("transferir o número
 * para a Stratus"), which is a normal topic in a telecom conversation.
 */
const ANNOUNCES_TRANSFER =
  /\b(?:[Tt]ransfer(?:ir|i|indo)|[Rr]epass(?:ar|ei|ando)|[Ee]ncaminh(?:ar|ei|ando|o))\b[^.!?\n]{0,60}?\bpara\s+(?:a\s+|o\s+|um\s+|uma\s+|nosso\s+|nossa\s+|nossos\s+)?(?:atendente|equipe|time|especialista|humano|consultor|consultora|vendedor|vendedora|respons[aá]vel|setor|comercial|financeiro|suporte|[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-zà-ú]+)/

/**
 * The AI cannot send images, prints or files. When it says it will, the
 * promise is false and a person has to deliver it ("Vou pegar um print aqui
 * e já te mando", "Já estou enviando o print do painel").
 */
const PROMISES_MEDIA =
  /\b(?:vou|já vou|irei|estou|já estou|já|vamos)\s+(?:te\s+)?(?:mand\w*|envi\w*|pegar|tirar|anexar)\b[^.!?\n]{0,40}?\b(?:prints?|imagens?|fotos?|v[ií]deos?|capturas?|screenshots?)\b/i

/**
 * The AI cannot schedule, book, check or call anyone. "Vou agendar uma
 * demonstração", "vou verificar com o time", "vou chamar o comercial": the
 * promise is empty unless a person takes the conversation.
 */
const PROMISES_ACTION =
  /\b(?:vou|irei|já vou|vamos)\s+(?:te\s+)?(?:agendar|marcar|reservar|providenciar|solicitar|acionar|chamar|confirmar|verificar|checar|consultar|buscar|conectar|colocar)\b/i

/** "Um momento." closing a promise: someone is supposed to act next. */
const STALLS =
  /\b(?:vou|irei|já vou|vamos|estou)\b[^\n]*?\b(?:um momento|um instante|só um segundo|só um segundinho|aguarde)\W*$/i

const PORTING = /n[uú]mero|linha|portabilidade|chip/i

export function replyAnnouncesHandoff(reply: string): boolean {
  if (PROMISES_MEDIA.test(reply)) return true
  if (PROMISES_ACTION.test(reply) || STALLS.test(reply.trim())) return true
  const match = ANNOUNCES_TRANSFER.exec(reply)
  return match !== null && !PORTING.test(match[0])
}

/**
 * Announced transfer to a person ("vou te transferir para a Viviane", "te
 * transfiro para um atendente", "vou passar para a Viviane", "já te
 * encaminhei para o time"). Narrower than `replyAnnouncesHandoff`: it drives
 * a SILENT handoff (ADR 0075), so it only fires on a transfer verb tied to a
 * person or team, never on promises to schedule, check or send media, on
 * third-person statements ("a Viviane explica depois") or number porting.
 */
const ROLE =
  '(?:a\\s+|o\\s+|um\\s+|uma\\s+|nosso\\s+|nossa\\s+)?(?:atendente|atendimento|equipe|time|especialista|humano|consultor|consultora|vendedor|vendedora|respons[aá]vel|comercial)\\b'
// A first name only counts after "a"/"o" ("para a Viviane"), never a product,
// payment method or weekday ("para Plano Pro", "para o Pix").
const NAME =
  '(?:a|o)\\s+(?!(?:Plano|Pix|Boleto|Cart[aã]o|Segunda|Ter[cç]a|Quarta|Quinta|Sexta|S[aá]bado|Domingo|Pro|Premium|Fatura|Contrato)\\b)[A-ZÁÉÍÓÚÂÊÔÃÕÇ][a-zà-ú]+(?![-\\w])'
const WHO = `(?:${ROLE}|${NAME})`
const ANNOUNCES_PERSON = new RegExp(
  `\\b(?:[Vv]ou|[Ii]rei|[Vv]amos|[Jj][aá] vou|[Ee]stou|[Jj][aá])\\s+(?:te\\s+|lhe\\s+)?(?:transferir|transferindo|transferi|repassar|repassando|encaminhar|encaminhando|encaminhei|passar|passando|direcionar|direcionando)\\b[^.!?\\n]{0,60}?\\bpara\\s+${WHO}` +
    `|\\b[Tt]e\\s+(?:transfiro|encaminho|repasso|passo)\\b[^.!?\\n]{0,60}?\\bpara\\s+${WHO}` +
    `|^\\s*(?:[Tt]ransferindo|[Ee]ncaminhando)\\b[^.!?\\n]{0,60}?\\bpara\\s+${WHO}`,
)

/** A promise to do something else in the same sentence ("te mando o QR"). */
const OTHER_PROMISE =
  /\b(?:mando|envio|busco|verifico|agendo|confirmo|marco|ligo|retorno)\b/i

export function replyAnnouncesTransfer(reply: string): boolean {
  const match = ANNOUNCES_PERSON.exec(reply)
  if (match === null || PORTING.test(match[0])) return false
  const before = reply.slice(0, match.index)
  const sentenceStart = Math.max(
    before.lastIndexOf('.'),
    before.lastIndexOf('!'),
    before.lastIndexOf('?'),
    before.lastIndexOf('\n'),
  )
  const after = reply.slice(match.index)
  const end = after.search(/[.!?\n]/)
  const sentence = reply.slice(
    sentenceStart + 1,
    end === -1 ? reply.length : match.index + end,
  )
  const rest = sentence.slice(match[0].length)
  return !OTHER_PROMISE.test(rest) && !OTHER_PROMISE.test(match[0])
}

/**
 * ADR 0075: a reply with the handoff marker, or one that clearly announces
 * the transfer without it, hands the conversation off SILENTLY: the text is
 * discarded and nothing reaches the customer. Shared by the real flow and
 * the evaluation runner so both behave the same.
 */
export function replyHandsOffSilently(reply: string): boolean {
  return (
    reply.includes(WHATSAPP_AI_HANDOFF_MARKER) || replyAnnouncesTransfer(reply)
  )
}
