/**
 * Detects a conversation where our auto-reply is talking to another bot
 * (another company's assistant, an IVR, an auto-responder): neither side
 * ever ends it, so the AI would answer forever and burn quota. The caller
 * hands such a conversation to a person and stops answering.
 *
 * Signals, from the newest messages (never from a single message alone):
 * - the contact says it is automated, after we already replied twice;
 * - the contact keeps sending the same text (menus, "não entendi");
 * - our replies keep repeating themselves;
 * - the contact answers within seconds, again and again (machine cadence).
 */
export interface LoopGuardMessage {
  direction: 'IN' | 'OUT'
  text: string | null
  createdAt: Date
  sentByAi: boolean
}

export type AiLoopReason =
  | 'self_declared_bot'
  | 'repeated_contact_messages'
  | 'repeated_ai_replies'
  | 'machine_cadence'

/** "Sou um assistente virtual", "atendimento automático", "digite 1 para". */
const SELF_DECLARED_BOT =
  /\b(?:assistente\s+virtual|atendimento\s+autom[aá]tico|mensagem\s+autom[aá]tica|resposta\s+autom[aá]tica|sou\s+(?:um|uma)\s+(?:bot|rob[oô]|ia\b|intelig[eê]ncia\s+artificial|chatbot)|chatbot|n[aã]o\s+(?:responda|responder)\s+(?:a\s+)?esta\s+mensagem|digite\s+\d+\s+para|tecle\s+\d+\s+para|escolha\s+uma\s+das\s+op[cç][oõ]es)\b/i

const MIN_AI_REPLIES_BEFORE_VERDICT = 2
const REPEAT_COUNT = 3
const REPEAT_SIMILARITY = 0.8
const CADENCE_COUNT = 5
const CADENCE_MAX_GAP_MS = 10_000

const normalize = (text: string | null) =>
  (text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

function similarity(a: string, b: string): number {
  if (!a || !b) return 0
  if (a === b) return 1
  const left = new Set(a.split(' '))
  const right = new Set(b.split(' '))
  let shared = 0
  for (const word of left) if (right.has(word)) shared += 1
  return shared / (left.size + right.size - shared)
}

/** The last `REPEAT_COUNT` texts all alike (each against the newest). */
function repeats(texts: string[]): boolean {
  if (texts.length < REPEAT_COUNT) return false
  const recent = texts.slice(-REPEAT_COUNT)
  const newest = recent[recent.length - 1]
  return recent.every((text) => similarity(text, newest) >= REPEAT_SIMILARITY)
}

/**
 * `messages` oldest first, the contact's message that triggers the reply
 * last. Returns why it looks like a bot-to-bot loop, or null.
 */
export function detectAiLoop(
  messages: readonly LoopGuardMessage[],
): AiLoopReason | null {
  const aiReplies = messages.filter((m) => m.direction === 'OUT' && m.sentByAi)
  if (aiReplies.length < MIN_AI_REPLIES_BEFORE_VERDICT) return null

  const inbound = messages.filter((m) => m.direction === 'IN')
  const newest = inbound[inbound.length - 1]
  if (newest?.text && SELF_DECLARED_BOT.test(newest.text)) {
    return 'self_declared_bot'
  }

  const inboundTexts = inbound
    .map((m) => normalize(m.text))
    .filter((text) => text.length > 0)
  if (repeats(inboundTexts)) return 'repeated_contact_messages'

  const aiTexts = aiReplies
    .map((m) => normalize(m.text))
    .filter((text) => text.length > 0)
  if (repeats(aiTexts)) return 'repeated_ai_replies'

  // Machine cadence: each of the last N contact messages came right after
  // one of our replies (a person rarely types back in under 10 s, 5 times).
  let quick = 0
  for (let i = messages.length - 1; i > 0 && quick < CADENCE_COUNT; i -= 1) {
    const current = messages[i]
    if (current.direction !== 'IN') continue
    const previous = messages[i - 1]
    if (
      previous.direction === 'OUT' &&
      previous.sentByAi &&
      current.createdAt.getTime() - previous.createdAt.getTime() <=
        CADENCE_MAX_GAP_MS
    ) {
      quick += 1
    } else {
      break
    }
  }
  return quick >= CADENCE_COUNT ? 'machine_cadence' : null
}

export const AI_LOOP_NOTE =
  'A IA parou de responder: a conversa parece ser com outro robô (assistente virtual ou resposta automática) e entraria em loop. Um atendente deve assumir ou encerrar.'
