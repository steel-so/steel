/**
 * The "Steel AI" system agent (ADR 0079): one per workspace, used wherever a
 * chat used to have no agent. It is told apart by `systemKey`, never by name,
 * so a person can still create an agent called "Steel AI".
 */
export const STEEL_AI_SYSTEM_KEY = 'steel-ai'

export const STEEL_AI_SYSTEM_AGENT = {
  name: 'Steel AI',
  description: 'Assistente padrão do workspace.',
  // Informational: the chat of the system agent uses the default Steel AI
  // prompt, tools and memory (see `isSystemAgent` in the chat service).
  instructions:
    'Assistente padrão do workspace. Usa as ferramentas e as permissões do Steel AI.',
} as const

/** Fields of an agent that may still be edited on the system agent. */
export const SYSTEM_AGENT_EDITABLE_FIELDS = [
  'avatarConfig',
  'modelKey',
] as const

export function isSystemAgent(agent: { systemKey: string | null }): boolean {
  return agent.systemKey !== null
}
