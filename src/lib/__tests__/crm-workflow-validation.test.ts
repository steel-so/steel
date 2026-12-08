import { describe, expect, it } from 'vitest'
import {
  blockingIssues,
  validateWorkflowDefinition,
} from '@/src/lib/crm-workflow/validation'
import type {
  CrmWorkflowDefinition,
  CrmWorkflowNodeData,
} from '@/src/schemas/crm-workflow.schema'

function flow(
  data: CrmWorkflowNodeData,
  options: { connected?: boolean } = {},
): CrmWorkflowDefinition {
  return {
    trigger: {
      id: 'trigger',
      position: { x: 0, y: 0 },
      data: { type: 'launch-manually', inputs: [] },
    },
    nodes: [{ id: 'n1', position: { x: 0, y: 0 }, data }],
    edges:
      options.connected === false
        ? []
        : [{ id: 'e1', source: 'trigger', target: 'n1' }],
  }
}

const messages = (def: CrmWorkflowDefinition) =>
  validateWorkflowDefinition(def).map((issue) => issue.message)

describe('validateWorkflowDefinition()', () => {
  it('accepts a complete flow', () => {
    expect(
      validateWorkflowDefinition(
        flow({ type: 'add-to-list', listId: 'list-1' }),
      ),
    ).toEqual([])
  })

  it('blocks a flow without a trigger', () => {
    const def = flow({ type: 'end-automation', outcome: 'Fim' })
    def.trigger.data = null
    expect(blockingIssues(validateWorkflowDefinition(def))[0].message).toBe(
      'Escolha o gatilho da automação.',
    )
  })

  it('blocks a trigger that leads nowhere', () => {
    const def = flow(
      { type: 'end-automation', outcome: 'Fim' },
      { connected: false },
    )
    expect(messages(def)).toContain('Ligue o gatilho à primeira etapa.')
  })

  it.each<[CrmWorkflowNodeData, string]>([
    [{ type: 'add-to-list', listId: '' }, 'Escolha a lista.'],
    [
      { type: 'send-email', to: '', subject: 'a', body: 'b' },
      'Informe o destinatário do e-mail.',
    ],
    [
      {
        type: 'send-whatsapp-template',
        connectionId: '',
        to: 'x',
        variables: [],
      },
      'Escolha o número de WhatsApp.',
    ],
    [
      { type: 'change-score', mode: 'add', points: 0 },
      'A pontuação a somar ou subtrair precisa ser maior que zero.',
    ],
    [
      { type: 'handoff-to-human' },
      'Escolha a pessoa ou a equipe que vai atender.',
    ],
    [
      {
        type: 'create-task',
        title: '',
        kind: 'TASK',
        dueIn: 1,
        dueUnit: 'days',
      },
      'Informe o título da tarefa.',
    ],
    [
      { type: 'notify', audience: 'USER', title: 't', body: 'b' },
      'Escolha quem recebe o aviso.',
    ],
    [{ type: 'end-automation', outcome: ' ' }, 'Dê um nome ao resultado.'],
  ])('flags a step with missing fields (%#)', (data, message) => {
    expect(messages(flow(data)).join(' | ')).toContain(message)
  })

  it('allows setting the score to zero', () => {
    expect(
      blockingIssues(
        validateWorkflowDefinition(
          flow({ type: 'change-score', mode: 'set', points: 0 }),
        ),
      ),
    ).toEqual([])
  })

  it('warns about a loose step without blocking the activation', () => {
    const def = flow({ type: 'end-automation', outcome: 'Fim' })
    def.nodes.push({
      id: 'n2',
      position: { x: 0, y: 0 },
      data: { type: 'add-to-list', listId: 'l' },
    })
    const issues = validateWorkflowDefinition(def)
    expect(issues.find((issue) => issue.nodeId === 'n2')?.severity).toBe(
      'warning',
    )
    expect(blockingIssues(issues)).toEqual([])
  })

  it('blocks a flow that loops back', () => {
    const def = flow({ type: 'add-to-list', listId: 'l' })
    def.nodes.push({
      id: 'n2',
      position: { x: 0, y: 0 },
      data: { type: 'add-to-list', listId: 'l' },
    })
    def.edges.push(
      { id: 'e2', source: 'n1', target: 'n2' },
      { id: 'e3', source: 'n2', target: 'n1' },
    )
    expect(messages(def)).toContain(
      'O fluxo volta para uma etapa anterior. Remova o ciclo.',
    )
  })

  it('warns when something follows the end node', () => {
    const def = flow({ type: 'end-automation', outcome: 'Fim' })
    def.nodes.push({
      id: 'n2',
      position: { x: 0, y: 0 },
      data: { type: 'add-to-list', listId: 'l' },
    })
    def.edges.push({ id: 'e2', source: 'n1', target: 'n2' })
    expect(messages(def).join(' ')).toContain(
      'nada roda depois de encerrar a automação',
    )
  })
})
