import type {
  AiChoiceAnswerDTO,
  AiChoiceCardDTO,
  AiChoiceKindDTO,
} from '@/types/steel-ai'

/**
 * Chat card of `ask_user_choice` (ADR 0080), rebuilt from the tool result
 * `data` (stream) or from the persisted TOOL row `raw` by copying an explicit
 * allow-list of fields. Dependency-free of the tool registry (like
 * `campaign/campaign-card.ts`) so mappers can use it.
 */

export const ASK_USER_CHOICE_TOOL_NAME = 'ask_user_choice'

/** Key of the structured answer stored in a USER message `raw`. */
export const CHOICE_ANSWER_RAW_KEY = 'choiceAnswer'

const KINDS: readonly AiChoiceKindDTO[] = [
  'single',
  'multi',
  'entity',
  'confirm',
]
const MAX_OPTIONS = 50
const MAX_TEXT = 500

type Rec = Record<string, unknown>

const isRec = (value: unknown): value is Rec =>
  !!value && typeof value === 'object' && !Array.isArray(value)

const text = (value: unknown, max = MAX_TEXT): string | null =>
  typeof value === 'string' ? value.slice(0, max) : null

/** The card of a `done` result; null when there is nothing to answer. */
export function readChoiceCard(data: unknown): AiChoiceCardDTO | null {
  if (!isRec(data)) return null
  if (data.status === 'no_options') return null
  const kind = KINDS.find((k) => k === data.kind)
  const question = text(data.question)
  if (!kind || !question || !Array.isArray(data.options)) return null

  const options: AiChoiceCardDTO['options'] = []
  for (const raw of data.options.slice(0, MAX_OPTIONS)) {
    if (!isRec(raw)) continue
    const id = text(raw.id, 64)
    const label = text(raw.label)
    if (!id || !label) continue
    const description = text(raw.description)
    options.push({ id, label, ...(description && { description }) })
  }
  if (options.length === 0) return null

  const entityType = text(data.entityType, 64)
  return {
    question,
    kind,
    ...(entityType && { entityType }),
    options,
    allowOther: data.allowOther === true,
    ...(typeof data.total === 'number' &&
      data.truncated === true && { total: data.total, truncated: true }),
  }
}

/** The structured answer kept in the USER row `raw`. */
export interface StoredChoiceAnswer extends AiChoiceAnswerDTO {
  toolCallId: string
}

/** Reads `raw.choiceAnswer` of a USER row (null for a normal message). */
export function readStoredChoiceAnswer(
  raw: unknown,
): StoredChoiceAnswer | null {
  if (!isRec(raw)) return null
  const stored = raw[CHOICE_ANSWER_RAW_KEY]
  if (!isRec(stored)) return null
  const toolCallId = text(stored.toolCallId, 200)
  if (!toolCallId) return null
  const strings = (value: unknown): string[] =>
    Array.isArray(value)
      ? value
          .filter((v): v is string => typeof v === 'string')
          .slice(0, MAX_OPTIONS)
          .map((v) => v.slice(0, MAX_TEXT))
      : []
  const other = text(stored.other)
  return {
    toolCallId,
    optionIds: strings(stored.optionIds),
    labels: strings(stored.labels),
    ...(other && { other }),
  }
}

/**
 * Line appended to the answer when it goes to the model: the ids of the
 * picked options (they were validated on the server; the label stays the
 * text the person sees).
 */
export function choiceAnswerNote(answer: StoredChoiceAnswer): string {
  if (answer.optionIds.length === 0) return ''
  return `[Escolha feita no cartão — ids: ${answer.optionIds.join(', ')}]`
}
