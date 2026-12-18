import z from 'zod'
import { AI_ATTACHMENT_MAX_PER_MESSAGE } from '@/src/lib/ai/attachments'
import { MAX_MENTIONS_PER_MESSAGE } from '@/src/lib/steel-agents/mention'

/** "<provider>:<model>" from the catalog; usability is checked by the service. */
export const AiModelKeyInputSchema = z.string().trim().min(3).max(100)

export const AiConversationModeSchema = z.enum([
  'EXPLORE',
  'AGENT',
  'AUTOPILOT',
  'TEST',
])

export const CreateAiConversationSchema = z.object({
  title: z.string().trim().max(200).optional(),
  /** Absent = EXPLORE on a new conversation; an existing one keeps its mode. */
  mode: AiConversationModeSchema.optional(),
  /** Model picked for the conversation (null/absent = default). */
  modelKey: AiModelKeyInputSchema.nullable().optional(),
  /** Agent to talk to (absent = the Steel AI system agent). */
  agentId: z.string().trim().min(1).max(64).optional(),
  /** "Novo chat": archives the active conversation of the agent and opens a new one. */
  startNew: z.boolean().optional(),
})
export type CreateAiConversationDTO = z.infer<typeof CreateAiConversationSchema>

export const UpdateAiConversationSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    mode: AiConversationModeSchema,
    pinned: z.boolean(),
    /** null = back to the default model. */
    modelKey: AiModelKeyInputSchema.nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, {
    message: 'Informe ao menos um campo',
  })
export type UpdateAiConversationDTO = z.infer<typeof UpdateAiConversationSchema>

/**
 * The user's pick on an `ask_user_choice` card (ADR 0080). Everything here is
 * untrusted: the server revalidates it against the options persisted with the
 * question and builds the message text itself.
 */
export const AiChoiceAnswerInputSchema = z.object({
  /** Tool call of the question being answered. */
  toolCallId: z.string().trim().min(1).max(200),
  optionIds: z.array(z.string().trim().min(1).max(64)).max(50).default([]),
  /** Free text of "Outro…". */
  other: z.string().max(500).optional(),
})
export type AiChoiceAnswerInput = z.output<typeof AiChoiceAnswerInputSchema>

export const SendAiMessageSchema = z
  .object({
    /** May be empty when the message only carries attachments. */
    content: z.string().trim().max(8000).default(''),
    /** Switches the conversation mode for this and the next turns. */
    mode: AiConversationModeSchema.optional(),
    /** Switches the conversation model for this and the next turns. */
    modelKey: AiModelKeyInputSchema.optional(),
    /** Files uploaded to this conversation and not sent yet. */
    attachmentIds: z
      .array(z.string().min(1).max(64))
      .max(
        AI_ATTACHMENT_MAX_PER_MESSAGE,
        `No máximo ${AI_ATTACHMENT_MAX_PER_MESSAGE} anexos por mensagem`,
      )
      .default([]),
    /** Answers a choice card: the text sent is rebuilt from the options. */
    choiceAnswer: AiChoiceAnswerInputSchema.optional(),
    /**
     * Agents mentioned with "@" (ADR 0081). Only ids: the server validates
     * them against the workspace and the person's permissions.
     */
    mentions: z
      .array(z.object({ agentId: z.string().trim().min(1).max(64) }))
      .max(
        MAX_MENTIONS_PER_MESSAGE,
        `No máximo ${MAX_MENTIONS_PER_MESSAGE} agentes por mensagem`,
      )
      .optional(),
  })
  .refine(
    (v) =>
      v.content.length > 0 || v.attachmentIds.length > 0 || !!v.choiceAnswer,
    {
      message: 'Mensagem não pode ser vazia',
      path: ['content'],
    },
  )
export type SendAiMessageDTO = z.infer<typeof SendAiMessageSchema>
/** Request body as the client sends it (defaults not applied yet). */
export type SendAiMessageInput = z.input<typeof SendAiMessageSchema>

/**
 * Confirming a pending action. DELETE actions require `doubleConfirmed: true`
 * (the UI asks twice); the server rejects otherwise.
 */
export const ConfirmAiPendingActionSchema = z.object({
  doubleConfirmed: z.boolean().optional(),
})
export type ConfirmAiPendingActionDTO = z.infer<
  typeof ConfirmAiPendingActionSchema
>

/** `GET .../ai/conversations?q=` — title search. */
export const ListAiConversationsQuerySchema = z.object({
  q: z.string().trim().min(1).max(200).optional(),
  /** Agent whose conversations to list (absent = the Steel AI system agent). */
  agentId: z.string().trim().min(1).max(64).optional(),
  /** `true` = the read-only history (archived), not the active conversation. */
  archived: z.literal('true').optional(),
})
export type ListAiConversationsQueryDTO = z.infer<
  typeof ListAiConversationsQuerySchema
>

export const AiPendingActionStatusSchema = z.enum([
  'PENDING',
  'EXECUTED',
  'FAILED',
  'CANCELED',
  'EXPIRED',
])

/** `GET .../ai/actions?status=&conversationId=` — the caller's own actions. */
export const ListAiPendingActionsQuerySchema = z.object({
  status: AiPendingActionStatusSchema.optional(),
  conversationId: z.string().min(1).max(64).optional(),
})
export type ListAiPendingActionsQueryDTO = z.infer<
  typeof ListAiPendingActionsQuerySchema
>
