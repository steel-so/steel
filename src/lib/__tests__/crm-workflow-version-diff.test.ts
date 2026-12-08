import { describe, expect, it } from 'vitest'
import { diffDefinitions } from '@/src/lib/crm-workflow/version-diff'
import type { CrmWorkflowDefinition } from '@/src/schemas/crm-workflow.schema'

const base = (): CrmWorkflowDefinition => ({
  trigger: {
    id: 'trigger',
    position: { x: 0, y: 0 },
    data: { type: 'launch-manually', inputs: [] },
  },
  nodes: [
    {
      id: 'n1',
      position: { x: 0, y: 0 },
      data: { type: 'change-score', mode: 'add', points: 10 },
    },
  ],
  edges: [{ id: 'e1', source: 'trigger', target: 'n1' }],
})

describe('diffDefinitions()', () => {
  it('reports identical definitions, ignoring node positions', () => {
    const moved = base()
    moved.nodes[0].position = { x: 400, y: 300 }
    expect(diffDefinitions(base(), moved).identical).toBe(true)
  })

  it('lists added, removed and changed steps', () => {
    const next = base()
    next.nodes = [
      {
        id: 'n1',
        position: { x: 0, y: 0 },
        data: { type: 'change-score', mode: 'subtract', points: 10 },
      },
      {
        id: 'n2',
        position: { x: 0, y: 0 },
        data: { type: 'end-automation', outcome: 'Fim' },
      },
    ]
    next.edges.push({ id: 'e2', source: 'n1', target: 'n2' })

    const diff = diffDefinitions(base(), next)

    expect(diff.nodesAdded).toEqual([{ id: 'n2', type: 'end-automation' }])
    expect(diff.nodesChanged).toEqual([
      { id: 'n1', type: 'change-score', fields: ['mode'] },
    ])
    expect(diff.edgesAdded).toBe(1)
    expect(diff.identical).toBe(false)

    const reverse = diffDefinitions(next, base())
    expect(reverse.nodesRemoved).toEqual([
      { id: 'n2', type: 'end-automation' },
    ])
    expect(reverse.edgesRemoved).toBe(1)
  })

  it('flags a changed trigger and a changed name', () => {
    const next = base()
    next.trigger.data = {
      type: 'on-a-schedule',
      cron: '0 9 * * *',
      timezone: 'America/Sao_Paulo',
    }
    next.settings = { name: 'Novo nome' }
    const diff = diffDefinitions(base(), next)
    expect(diff.triggerChanged).toBe(true)
    expect(diff.settingsChanged).toBe(true)
  })
})
