import { getExample } from 'open-bot-avatar'
import type { SteelAgentInput } from '@/src/hooks/use-steel-agents'
import type { AiReasoningEffort } from '@/src/lib/ai/models'

/** Accent colours offered by the creation wizard (avatar step). */
export const CUSTOM_AGENT_COLORS = [
  { key: 'blue', label: 'Azul', hex: '#3b82f6' },
  { key: 'green', label: 'Verde', hex: '#22c55e' },
  { key: 'amber', label: 'Âmbar', hex: '#f59e0b' },
  { key: 'rose', label: 'Rosa', hex: '#f43f5e' },
  { key: 'violet', label: 'Violeta', hex: '#8b5cf6' },
  { key: 'slate', label: 'Cinza', hex: '#64748b' },
] as const

export interface CustomAgentAnswers {
  name: string
  description: string
  instructions: string
  /** null = the workspace default model. */
  modelKey: string | null
  /** null/absent = the provider default effort. */
  reasoningEffort?: AiReasoningEffort | null
  color: (typeof CUSTOM_AGENT_COLORS)[number]['key']
  /** Shape of the avatar lib (`getExample` id); null = the default shape. */
  shapeId: string | null
  /** Tools of the template (none for a plain chat agent). */
  tools?: { toolName: string; mode: 'AUTO' | 'APPROVAL' }[]
}

export const DEFAULT_CUSTOM_AGENT_ANSWERS: CustomAgentAnswers = {
  name: '',
  description: '',
  instructions: '',
  modelKey: null,
  color: 'blue',
  shapeId: null,
}

export type CustomAgentStep = 'IDENTITY' | 'MODEL' | 'AVATAR' | 'REVIEW'

/** pt-BR problems that block leaving a step (empty = ready). */
export function customAgentStepProblems(
  step: CustomAgentStep,
  answers: CustomAgentAnswers,
): string[] {
  if (step !== 'IDENTITY') return []
  const problems: string[] = []
  if (!answers.name.trim()) problems.push('Dê um nome ao agente.')
  if (!answers.instructions.trim()) {
    problems.push('Explique como o agente deve se comportar.')
  }
  return problems
}

function avatarOf(answers: CustomAgentAnswers): Record<string, unknown> {
  const definition = answers.shapeId ? getExample(answers.shapeId) : undefined
  return definition
    ? { color: answers.color, definition }
    : { color: answers.color }
}

/**
 * Body of a chat agent: manual trigger (no routines; a template may offer one in the chat), owned by who
 * creates it. Creation still goes through the governance of the workspace.
 */
export function buildCustomAgentInput(
  answers: CustomAgentAnswers,
  ownerId: string,
): SteelAgentInput {
  return {
    name: answers.name.trim(),
    description: answers.description.trim() || null,
    instructions: answers.instructions.trim(),
    mode: 'CHAT',
    modelKey: answers.modelKey,
    ...(answers.reasoningEffort
      ? { reasoningEffort: answers.reasoningEffort }
      : {}),
    avatarConfig: avatarOf(answers),
    triggerType: 'MANUAL',
    cron: null,
    timezone: 'America/Sao_Paulo',
    eventKey: null,
    enabled: true,
    ownerId,
    maxToolRounds: 8,
    monthlyRunCap: null,
    tools: answers.tools ? answers.tools.map((tool) => ({ ...tool })) : [],
  }
}
