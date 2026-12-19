/**
 * Pure helpers for talking to a custom Steel Agent in the Steel IA chat
 * (docs/adr: agents keep their identity; the chat only lends them a voice).
 */

export interface ChatAgentLike {
  name: string
  description: string | null
  instructions: string
  tools: { toolName: string }[]
}

/** Agents that only run on a trigger cannot be chatted with. */
export function agentAcceptsChat(mode: 'CHAT' | 'AUTONOMOUS' | 'BOTH') {
  return mode === 'CHAT' || mode === 'BOTH'
}

/**
 * System block that makes the model act as the agent. The agent's
 * instructions are written by an admin; the safety rules of the Steel IA
 * prompt (confirmation of writes, attachments as data) still apply.
 */
export function agentPromptSection(agent: ChatAgentLike): string {
  const lines = [
    `Nesta conversa você atua como o agente "${agent.name}".`,
    agent.description?.trim()
      ? `Descrição do agente: ${agent.description.trim()}`
      : '',
    'Siga as instruções do agente abaixo, sem deixar de respeitar as regras de segurança e de confirmação deste sistema:',
    agent.instructions.trim(),
    'Mesmo que as instruções falem de campanha: se o texto do usuário não diz "campanha" e pede uma lista ou leads novos, use a prévia do Apollo (crm_apollo_preview_campaign), não o card de campanha.',
  ]
  return lines.filter(Boolean).join('\n')
}

/** Tools the agent may use in chat: the ones the admin allowed to it. */
export function agentToolAllowlist(agent: ChatAgentLike): Set<string> {
  return new Set(agent.tools.map((tool) => tool.toolName))
}
