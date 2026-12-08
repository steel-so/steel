import type {
  CrmWorkflowDefinition,
  CrmWorkflowDefinitionDiff,
} from '@/src/schemas/crm-workflow.schema'

/**
 * Summary of what changed between two definitions: the trigger, the name and
 * description, the nodes added, removed or edited (with the fields touched) and
 * how many connections came or went. Positions do not count: dragging a node
 * is not a change of behavior.
 */

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b))
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, sortKeys(item)]),
    )
  }
  return value
}

function changedFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): string[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  return [...keys].filter((key) => !same(before[key], after[key])).sort()
}

function edgeKey(edge: CrmWorkflowDefinition['edges'][number]): string {
  return `${edge.source}:${edge.sourceHandle ?? ''}->${edge.target}`
}

export function diffDefinitions(
  from: CrmWorkflowDefinition,
  to: CrmWorkflowDefinition,
): CrmWorkflowDefinitionDiff {
  const triggerChanged = !same(from.trigger.data, to.trigger.data)
  const settingsChanged = !same(from.settings ?? {}, to.settings ?? {})

  const fromNodes = new Map(from.nodes.map((node) => [node.id, node]))
  const toNodes = new Map(to.nodes.map((node) => [node.id, node]))

  const nodesAdded = to.nodes
    .filter((node) => !fromNodes.has(node.id))
    .map((node) => ({ id: node.id, type: node.data.type }))
  const nodesRemoved = from.nodes
    .filter((node) => !toNodes.has(node.id))
    .map((node) => ({ id: node.id, type: node.data.type }))
  const nodesChanged = to.nodes.flatMap((node) => {
    const before = fromNodes.get(node.id)
    if (!before) return []
    const fields = changedFields(
      before.data as Record<string, unknown>,
      node.data as Record<string, unknown>,
    )
    return fields.length > 0
      ? [{ id: node.id, type: node.data.type, fields }]
      : []
  })

  const fromEdges = new Set(from.edges.map(edgeKey))
  const toEdges = new Set(to.edges.map(edgeKey))
  const edgesAdded = [...toEdges].filter((key) => !fromEdges.has(key)).length
  const edgesRemoved = [...fromEdges].filter((key) => !toEdges.has(key)).length

  return {
    triggerChanged,
    settingsChanged,
    nodesAdded,
    nodesRemoved,
    nodesChanged,
    edgesAdded,
    edgesRemoved,
    identical:
      !triggerChanged &&
      !settingsChanged &&
      nodesAdded.length === 0 &&
      nodesRemoved.length === 0 &&
      nodesChanged.length === 0 &&
      edgesAdded === 0 &&
      edgesRemoved === 0,
  }
}
