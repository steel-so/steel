import type {
  CrmWorkflowDefinition,
  CrmWorkflowNode,
} from '@/src/schemas/crm-workflow.schema'
import { workflowActionLabel } from './action-catalog'

/**
 * Checks a definition before it goes live (and while it is edited): the
 * trigger is chosen, every step has what it needs, nothing is unreachable and
 * the flow does not loop back. `error` blocks the activation; `warning` only
 * shows in the editor. Messages are pt-BR, they are what the user reads.
 */

export type WorkflowIssueSeverity = 'error' | 'warning'

export interface WorkflowIssue {
  /** Node id, or `trigger`. */
  nodeId: string
  severity: WorkflowIssueSeverity
  message: string
}

const blank = (value: string | undefined | null): boolean =>
  !value || value.trim().length === 0

export function nodeIssues(node: CrmWorkflowNode): string[] {
  const data = node.data
  const out: string[] = []
  switch (data.type) {
    case 'send-email':
      if (blank(data.to)) out.push('Informe o destinatário do e-mail.')
      if (blank(data.subject)) out.push('Informe o assunto do e-mail.')
      if (blank(data.body)) out.push('Escreva o corpo do e-mail.')
      break
    case 'send-whatsapp-template':
      if (blank(data.connectionId)) out.push('Escolha o número de WhatsApp.')
      if (blank(data.to)) out.push('Informe o telefone do contato.')
      if (blank(data.templateId) && blank(data.text)) {
        out.push('Escolha um modelo aprovado ou escreva o texto.')
      }
      break
    case 'add-to-list':
    case 'remove-from-list':
      if (blank(data.listId)) out.push('Escolha a lista.')
      break
    case 'change-score':
      if (data.mode !== 'set' && data.points === 0) {
        out.push('A pontuação a somar ou subtrair precisa ser maior que zero.')
      }
      break
    case 'handoff-to-human':
      if (blank(data.assigneeId) && blank(data.teamId)) {
        out.push('Escolha a pessoa ou a equipe que vai atender.')
      }
      break
    case 'create-opportunity':
      if (blank(data.name)) out.push('Informe o nome da oportunidade.')
      break
    case 'create-task':
      if (blank(data.title)) out.push('Informe o título da tarefa.')
      break
    case 'notify':
      if (blank(data.title)) out.push('Escreva o título do aviso.')
      if (blank(data.body)) out.push('Escreva a mensagem do aviso.')
      if (data.audience === 'USER' && blank(data.userId)) {
        out.push('Escolha quem recebe o aviso.')
      }
      if (data.audience === 'TEAM' && blank(data.teamId)) {
        out.push('Escolha a equipe que recebe o aviso.')
      }
      break
    case 'end-automation':
      if (blank(data.outcome)) out.push('Dê um nome ao resultado.')
      break
    case 'create-ticket':
      if (blank(data.title)) out.push('Informe o título do chamado.')
      break
    default:
      break
  }
  return out
}

function reachableFromTrigger(def: CrmWorkflowDefinition): Set<string> {
  const next = new Map<string, string[]>()
  for (const edge of def.edges) {
    next.set(edge.source, [...(next.get(edge.source) ?? []), edge.target])
  }
  const seen = new Set<string>(['trigger'])
  const stack = ['trigger']
  while (stack.length > 0) {
    const id = stack.pop() as string
    for (const target of next.get(id) ?? []) {
      if (seen.has(target)) continue
      seen.add(target)
      stack.push(target)
    }
  }
  return seen
}

/** The id of one node that sits on a cycle, or null when the flow is acyclic. */
function findCycle(def: CrmWorkflowDefinition): string | null {
  const next = new Map<string, string[]>()
  for (const edge of def.edges) {
    next.set(edge.source, [...(next.get(edge.source) ?? []), edge.target])
  }
  const state = new Map<string, 1 | 2>()
  const visit = (id: string): string | null => {
    state.set(id, 1)
    for (const target of next.get(id) ?? []) {
      const seen = state.get(target)
      if (seen === 1) return target
      if (seen === undefined) {
        const found = visit(target)
        if (found) return found
      }
    }
    state.set(id, 2)
    return null
  }
  return visit('trigger')
}

export function validateWorkflowDefinition(
  def: CrmWorkflowDefinition,
): WorkflowIssue[] {
  const issues: WorkflowIssue[] = []

  if (!def.trigger.data) {
    issues.push({
      nodeId: 'trigger',
      severity: 'error',
      message: 'Escolha o gatilho da automação.',
    })
  }

  const hasStart = def.edges.some((edge) => edge.source === 'trigger')
  if (def.nodes.length > 0 && !hasStart) {
    issues.push({
      nodeId: 'trigger',
      severity: 'error',
      message: 'Ligue o gatilho à primeira etapa.',
    })
  }
  if (def.nodes.length === 0) {
    issues.push({
      nodeId: 'trigger',
      severity: 'warning',
      message: 'A automação ainda não tem nenhuma etapa.',
    })
  }

  const reachable = reachableFromTrigger(def)
  for (const node of def.nodes) {
    const label = node.data.label || workflowActionLabel(node.data.type)
    for (const message of nodeIssues(node)) {
      issues.push({
        nodeId: node.id,
        severity: 'error',
        message: `${label}: ${message}`,
      })
    }
    if (!reachable.has(node.id)) {
      issues.push({
        nodeId: node.id,
        severity: 'warning',
        message: `${label}: etapa solta, nada leva até ela.`,
      })
    }
    if (
      node.data.type === 'end-automation' &&
      def.edges.some((edge) => edge.source === node.id)
    ) {
      issues.push({
        nodeId: node.id,
        severity: 'warning',
        message: `${label}: nada roda depois de encerrar a automação.`,
      })
    }
  }

  const cycle = findCycle(def)
  if (cycle) {
    issues.push({
      nodeId: cycle,
      severity: 'error',
      message: 'O fluxo volta para uma etapa anterior. Remova o ciclo.',
    })
  }

  return issues
}

export function blockingIssues(
  issues: readonly WorkflowIssue[],
): WorkflowIssue[] {
  return issues.filter((issue) => issue.severity === 'error')
}
