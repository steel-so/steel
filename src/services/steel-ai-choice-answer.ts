import type { Prisma } from '@prisma/client'
import { conflict } from '@/src/errors'
import { validationError } from '@/src/errors/app-error'
import {
  ASK_USER_CHOICE_TOOL_NAME,
  CHOICE_ANSWER_RAW_KEY,
  choiceAnswerNote,
} from '@/src/lib/ai/choice-card'
import {
  readOfferedChoice,
  validateChoiceAnswer,
} from '@/src/lib/ai/tools/ask-choice'
import { err, ok, type Result } from '@/src/lib/result'
import { AiMessageRepository } from '@/src/repositories/ai-conversation.repository'
import type { AiChoiceAnswerInput } from '@/src/schemas/steel-ai.schema'

/** A choice answer that passed the server-side revalidation. */
export interface ResolvedChoiceAnswer {
  /** The TOOL row that holds the question; it is locked when saving. */
  toolMessageId: string
  /** Human-readable text of the USER message (labels, or the free text). */
  content: string
  /** Stored in the USER message `raw`. */
  raw: Prisma.InputJsonValue
  /** Appended to what the model reads (the validated ids). */
  note: string
}

/**
 * Revalidates the answer to an `ask_user_choice` card (ADR 0080). The ids
 * come from the client, so they are only accepted when they were among the
 * options persisted with the question (TOOL row `raw`); labels and the
 * message text are rebuilt here, never taken from the client. A question
 * that already has a later user message is closed (answered or expired).
 */
export async function resolveChoiceAnswer(
  conversationId: string,
  input: AiChoiceAnswerInput,
): Promise<Result<ResolvedChoiceAnswer>> {
  const row = await AiMessageRepository.findToolResult(
    conversationId,
    input.toolCallId,
    ASK_USER_CHOICE_TOOL_NAME,
  )
  if (!row.ok) return row
  const offered = row.value ? readOfferedChoice(row.value.raw) : null
  if (!row.value || !offered) {
    return err(validationError('Pergunta não encontrada nesta conversa'))
  }

  const closed = await AiMessageRepository.hasUserMessageAfter(
    conversationId,
    row.value.createdAt,
  )
  if (!closed.ok) return closed
  if (closed.value) {
    return err(conflict('Esta pergunta já foi respondida ou expirou'))
  }

  const checked = validateChoiceAnswer(offered, {
    optionIds: input.optionIds,
    other: input.other,
  })
  if (!checked.ok) return checked

  const labelOf = new Map<string, string>()
  for (const option of offered.options) {
    const label = (option as { label?: unknown }).label
    labelOf.set(option.id, typeof label === 'string' ? label : option.id)
  }
  const labels = checked.value.optionIds.map((id) => labelOf.get(id) ?? id)
  const answer = {
    toolCallId: input.toolCallId,
    optionIds: checked.value.optionIds,
    labels,
    ...(checked.value.other && { other: checked.value.other }),
  }
  return ok({
    toolMessageId: row.value.id,
    content: checked.value.other ?? labels.join(', '),
    raw: { [CHOICE_ANSWER_RAW_KEY]: answer } as Prisma.InputJsonValue,
    note: choiceAnswerNote(answer),
  })
}
