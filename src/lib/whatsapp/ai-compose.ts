/**
 * Pure composition of the WhatsApp AI system text. Shared by the reply
 * service, the eval runner and the "Ver prompt final" preview (client-safe).
 */
export const WHATSAPP_AI_HANDOFF_MARKER = '[[TRANSFERIR_ATENDENTE]]'
const HANDOFF_SYSTEM_INSTRUCTION = `\n\nSe o cliente pedir para falar com uma pessoa/atendente, ou se você não conseguir ajudar com o que ele precisa, inclua o marcador exato ${WHATSAPP_AI_HANDOFF_MARKER} em algum ponto da sua resposta. A transferência é silenciosa: com o marcador, o texto da resposta é descartado e nada é enviado ao cliente. Isso vale sempre que as instruções acima mandarem transferir, encaminhar ou passar a conversa para alguém (um atendente, uma equipe ou uma pessoa pelo nome): só dizer que vai transferir NÃO transfere, o marcador é o que faz a conversa chegar a uma pessoa. Siga as instruções acima ao pé da letra: quando mandarem transferir sem responder nada, responda SOMENTE com o marcador, sem nenhuma outra frase — não prometa enviar, buscar ou encaminhar nada.`
/**
 * The history holds what the company already sent (campaigns, templates,
 * cadences, documents) as the assistant's earlier messages. Short or vague
 * answers must be read against the last one.
 */
const CONVERSATION_CONTEXT_INSTRUCTION =
  '\n\nContexto da conversa: as mensagens enviadas pela empresa antes da resposta do cliente (campanhas, templates, cadências, documentos) aparecem no histórico como suas mensagens anteriores. Quando o cliente responder algo curto ou ambíguo ("sim", "ok", "pode ser", "vlw"), entenda como resposta à última mensagem da empresa e continue a partir dela — não recomece a conversa nem pergunte de novo o que já foi dito.'

/** True when the user's own prompt teaches the model the handoff marker. */
export function promptCitesHandoffMarker(systemPrompt: string): boolean {
  return systemPrompt.includes(WHATSAPP_AI_HANDOFF_MARKER)
}

/**
 * True when every line that cites the marker also forbids or exemplifies it
 * ("nunca escreva ...", "exemplo: ..."), so the prompt probably does not teach
 * the model to use it. Only drives an editor warning; composition still
 * follows `promptCitesHandoffMarker`.
 */
export function promptMarkerLooksLikeExample(systemPrompt: string): boolean {
  const lines = systemPrompt
    .split(/\r?\n/)
    .filter((line) => line.includes(WHATSAPP_AI_HANDOFF_MARKER))
  return (
    lines.length > 0 &&
    lines.every((line) =>
      /\b(nunca|jamais|n[aã]o|evite|exemplo|ex\.?:)/i.test(line),
    )
  )
}

const BUTTON_INSTRUCTION_LABEL =
  'Instrução para esta resposta (o cliente clicou num botão):'

export interface ComposeWhatsAppAiSystemPromptInput {
  /** The workspace's own WhatsApp prompt (the source of truth). */
  systemPrompt: string
  /** Button / template instruction for this single reply, if any. */
  instruction?: string | null
  /** Tool, media, limits, knowledge-base and campaign sections (already
   * rendered, each starting with "\n\n"); kept in both modes. */
  zapToolsSection?: string
  mediaSection?: string
  limitsSection?: string
  knowledgeBaseSection?: string
  campaignSection?: string
}

/**
 * Exact final system text of a WhatsApp AI reply. Pure: also used by the
 * "Ver prompt final" preview and the eval runner (ADR 0039).
 *
 * - Prompt cites `[[TRANSFERIR_ATENDENTE]]`: the user owns the handoff
 *   rule. No platform sentence is added (no handoff or conversation-context
 *   instruction, no button label); the button/template instruction is
 *   concatenated right after the prompt.
 * - Otherwise (legacy prompts): internal handoff + context instructions
 *   and the button label, as before.
 */
export function composeWhatsAppAiSystemPrompt(
  input: ComposeWhatsAppAiSystemPromptInput,
): string {
  const {
    systemPrompt,
    instruction,
    zapToolsSection = '',
    mediaSection = '',
    limitsSection = '',
    knowledgeBaseSection = '',
    campaignSection = '',
  } = input
  if (promptCitesHandoffMarker(systemPrompt)) {
    return (
      systemPrompt +
      (instruction ? `\n\n${instruction}` : '') +
      zapToolsSection +
      mediaSection +
      limitsSection +
      knowledgeBaseSection +
      campaignSection
    )
  }
  return (
    systemPrompt +
    zapToolsSection +
    HANDOFF_SYSTEM_INSTRUCTION +
    mediaSection +
    CONVERSATION_CONTEXT_INSTRUCTION +
    limitsSection +
    knowledgeBaseSection +
    campaignSection +
    (instruction ? `\n\n${BUTTON_INSTRUCTION_LABEL} ${instruction}` : '')
  )
}
