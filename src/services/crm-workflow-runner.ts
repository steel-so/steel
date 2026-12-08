import type { Prisma } from '@prisma/client'
import {
  finalRunStatus,
  safeErrorMessage,
  stepStatusOf,
} from '@/src/lib/crm-workflow/run-status'
import { sendEmail } from '@/src/lib/mail/send'
import { prisma } from '@/src/lib/prisma'
import { enqueueCrmWorkflowResume } from '@/src/lib/queue/crm-workflow-delay'
import { parseCrmWorkflowDefinition } from '@/src/mappers/crm-workflow.mapper'
import {
  CrmWorkflowRunRepository,
  CrmWorkflowVersionRepository,
} from '@/src/repositories/crm-workflow.repository'
import type { StepOutcome } from '@/src/repositories/crm-workflow-gate.repository'
import type {
  CrmWorkflowCondition,
  CrmWorkflowDefinition,
  CrmWorkflowEntity,
  CrmWorkflowFilterOperator,
  CrmWorkflowNode,
  CrmWorkflowTriggerType,
} from '@/src/schemas/crm-workflow.schema'
import { CrmCommunicationBlockService } from './crm-communication-block.service'
import {
  notifyCrmWorkflowFailed,
  notifyCrmWorkflowWaiting,
} from './crm-notifications'
import {
  checkGate,
  claimWaitingRun,
  holdDelayedRun,
  holdRunningRun,
  loadRunSteps,
  recordRunTimeline,
} from './crm-workflow-gate'

/**
 * Engine in-process — caminha pelo grafo a partir do trigger, executa cada
 * node alcançável e grava um `CrmWorkflowRunStep`. Suporta:
 *  - create/update/delete/search/create-or-update-record (5 entidades CRM)
 *  - filter (continua/para)
 *  - if-else (segue branch por sourceHandle "true"/"false")
 *  - delay (pauses the run as WAITING, persists scope + pending steps in
 *    `run.state` and schedules a delayed BullMQ job that resumes it —
 *    `resumeCrmWorkflowAfterDelay`; a test run only records the delay)
 *  - send-email (via lib de mail já existente do Steel)
 *  - draft-email (não persiste nada — apenas retorna o rascunho resolvido)
 *  - send-whatsapp-template / create-ticket (cross-engine: WhatsApp respeita
 *    opt-out e janela de 24 h; chamado do ServiceDesk)
 *  - iterator (relata tamanho/amostra da fonte; não expande o loop)
 *  - form (pausa o run — WAITING; retomado via resumeCrmWorkflow)
 */

/**
 * Loaded on demand: the cross-engine service pulls in the CRM, ServiceDesk
 * and WhatsApp services, which import this module back.
 */
const crossEngine = () =>
  import('./cross-engine-actions.service').then((m) => m.CrossEngineActions)

/** The lead/list/task/notify actions live in their own module. */
const automationActions = () => import('./crm-workflow-actions')

type RunContext = {
  runId: string
  workspaceId: string
  actingUserId: string
  triggerType: CrmWorkflowTriggerType
  triggerPayload: unknown
  /** Dados disponíveis pra expression resolver. */
  scope: Record<string, unknown>
  testMode: boolean
  /** Injected clock: when a delay ends is computed from it. */
  now: () => Date
}

export type RunCrmWorkflowParams = {
  runId: string
  workspaceId: string
  actingUserId: string
  definition: CrmWorkflowDefinition
  triggerType: CrmWorkflowTriggerType
  triggerPayload: unknown
  testMode: boolean
  /** Clock override (tests). Defaults to the system clock. */
  now?: () => Date
}

const systemClock = () => new Date()

const ENTITY_DELEGATE = {
  company: 'crmCompany',
  person: 'crmPerson',
  opportunity: 'crmOpportunity',
  task: 'crmTask',
  note: 'crmNote',
} as const satisfies Record<CrmWorkflowEntity, string>

/* ============================ expression =============================== */

const TEMPLATE_RE = /\{\{\s*([^}]+?)\s*\}\}/g

function getPath(scope: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((acc, key) => {
    if (acc === null || acc === undefined) return undefined
    if (typeof acc !== 'object') return undefined
    return (acc as Record<string, unknown>)[key]
  }, scope)
}

/**
 * Resolve "{{a.b}} - {{c}}" contra o scope.
 *  - String inteira igual a uma expressão → retorna o valor cru (preserva tipo).
 *  - Caso contrário, interpolação em string.
 */
function resolveExpression(
  value: unknown,
  scope: Record<string, unknown>,
): unknown {
  if (typeof value !== 'string') return value
  const wholeMatch = value.match(/^\{\{\s*([^}]+?)\s*\}\}$/)
  if (wholeMatch) return getPath(scope, wholeMatch[1])
  return value.replace(TEMPLATE_RE, (_, path: string) => {
    const v = getPath(scope, path.trim())
    if (v === undefined || v === null) return ''
    if (typeof v === 'object') return JSON.stringify(v)
    return String(v)
  })
}

function resolveFields(
  fields: Record<string, string>,
  scope: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, expr] of Object.entries(fields)) {
    out[key] = resolveExpression(expr, scope)
  }
  return out
}

/* ============================ conditions =============================== */

function compare(
  left: unknown,
  op: CrmWorkflowFilterOperator,
  right: unknown,
): boolean {
  const l = left ?? null
  const r = right ?? null
  switch (op) {
    case 'equals':
      return String(l) === String(r)
    case 'not_equals':
      return String(l) !== String(r)
    case 'contains':
      return typeof l === 'string' && l.includes(String(r))
    case 'not_contains':
      return typeof l === 'string' && !l.includes(String(r))
    case 'is_empty':
      return l === null || l === '' || (Array.isArray(l) && l.length === 0)
    case 'is_not_empty':
      return !(l === null || l === '' || (Array.isArray(l) && l.length === 0))
    case 'gt':
      return Number(l) > Number(r)
    case 'gte':
      return Number(l) >= Number(r)
    case 'lt':
      return Number(l) < Number(r)
    case 'lte':
      return Number(l) <= Number(r)
  }
}

function evalConditions(
  conditions: CrmWorkflowCondition[],
  scope: Record<string, unknown>,
): boolean {
  return conditions.every((c) => {
    const left = resolveExpression(c.field, scope)
    const right = resolveExpression(c.value ?? '', scope)
    return compare(left, c.operator, right)
  })
}

/* ========================= entity dispatch ============================= */

type EntityClient = {
  create: (args: { data: Record<string, unknown> }) => Promise<{ id: string }>
  update: (args: {
    where: { id: string }
    data: Record<string, unknown>
  }) => Promise<{ id: string }>
  findMany: (args: {
    where: Record<string, unknown>
    take?: number
  }) => Promise<Array<{ id: string }>>
  findFirst: (args: {
    where: Record<string, unknown>
  }) => Promise<{ id: string } | null>
}

function getEntityClient(entity: CrmWorkflowEntity): EntityClient {
  const delegate = ENTITY_DELEGATE[entity]
  return (prisma as unknown as Record<string, EntityClient>)[delegate]
}

function withScopeFields(
  workspaceId: string,
  actingUserId: string,
  fields: Record<string, unknown>,
): Record<string, unknown> {
  // Limpa campos vazios pra não sobrescrever required do Prisma.
  const cleaned: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(fields)) {
    if (v === '' || v === null || v === undefined) continue
    cleaned[k] = v
  }
  return {
    ...cleaned,
    workspaceId,
    createdById: actingUserId,
  }
}

/* ============================ executors ================================ */

async function executeNode(
  node: CrmWorkflowNode,
  ctx: RunContext,
): Promise<{
  output: unknown
  sourceHandle?: string
  pause?: boolean
  /** Set by a delay step: pause the run for this long. */
  delayMs?: number
  /** Set by the end node: stop the run here with this outcome. */
  end?: { outcome: string }
}> {
  const { data } = node
  const scope = ctx.scope
  switch (data.type) {
    case 'create-record': {
      const fields = resolveFields(data.fields, scope)
      if (ctx.testMode) return { output: { simulated: true, fields } }
      const client = getEntityClient(data.entity)
      const created = await client.create({
        data: withScopeFields(ctx.workspaceId, ctx.actingUserId, fields),
      })
      return { output: { id: created.id, ...fields } }
    }
    case 'update-record': {
      const id = String(resolveExpression(data.recordId, scope) ?? '')
      const fields = resolveFields(data.fields, scope)
      if (!id) return { output: { skipped: true, reason: 'no recordId' } }
      if (ctx.testMode) return { output: { simulated: true, id, fields } }
      const client = getEntityClient(data.entity)
      const updated = await client.update({
        where: { id },
        data: { ...fields, updatedById: ctx.actingUserId },
      })
      return { output: { id: updated.id, ...fields } }
    }
    case 'delete-record': {
      const id = String(resolveExpression(data.recordId, scope) ?? '')
      if (!id) return { output: { skipped: true, reason: 'no recordId' } }
      if (ctx.testMode) return { output: { simulated: true, id } }
      const client = getEntityClient(data.entity)
      await client.update({
        where: { id },
        data: { deletedAt: new Date(), updatedById: ctx.actingUserId },
      })
      return { output: { id, deleted: true } }
    }
    case 'search-records': {
      const where: Record<string, unknown> = {
        workspaceId: ctx.workspaceId,
        deletedAt: null,
      }
      for (const cond of data.conditions) {
        const field = String(resolveExpression(cond.field, scope) ?? '')
        const value = resolveExpression(cond.value ?? '', scope)
        if (!field) continue
        switch (cond.operator) {
          case 'equals':
            where[field] = value
            break
          case 'not_equals':
            where[field] = { not: value }
            break
          case 'contains':
            where[field] = { contains: String(value), mode: 'insensitive' }
            break
          case 'gt':
            where[field] = { gt: Number(value) }
            break
          case 'lt':
            where[field] = { lt: Number(value) }
            break
          case 'is_empty':
            where[field] = null
            break
          case 'is_not_empty':
            where[field] = { not: null }
            break
          default:
            break
        }
      }
      const client = getEntityClient(data.entity)
      const results = await client.findMany({ where, take: data.limit })
      return { output: results }
    }
    case 'create-or-update-record': {
      const lookupValue = resolveExpression(data.lookupValue, scope)
      const fields = resolveFields(data.fields, scope)
      const client = getEntityClient(data.entity)
      const existing = await client.findFirst({
        where: {
          workspaceId: ctx.workspaceId,
          deletedAt: null,
          [data.lookupField]: lookupValue,
        },
      })
      if (ctx.testMode)
        return { output: { simulated: true, lookupValue, fields } }
      if (existing) {
        const updated = await client.update({
          where: { id: existing.id },
          data: { ...fields, updatedById: ctx.actingUserId },
        })
        return { output: { id: updated.id, action: 'updated', ...fields } }
      }
      const created = await client.create({
        data: withScopeFields(ctx.workspaceId, ctx.actingUserId, {
          ...fields,
          [data.lookupField]: lookupValue,
        }),
      })
      return { output: { id: created.id, action: 'created', ...fields } }
    }
    case 'filter': {
      const passes = evalConditions(data.conditions, scope)
      return { output: { passes } }
    }
    case 'if-else': {
      const passes = evalConditions(data.conditions, scope)
      return {
        output: { branch: passes ? 'true' : 'false' },
        sourceHandle: passes ? 'true' : 'false',
      }
    }
    case 'delay': {
      const ms = delayToMs(data.amount, data.unit)
      // A test run previews the flow: it records the delay and moves on.
      if (ctx.testMode) return { output: { simulated: true, delayMs: ms } }
      // The loop pauses the run and schedules the resume (delayed job).
      return { output: { delayMs: ms }, delayMs: ms }
    }
    case 'send-email': {
      const to = String(resolveExpression(data.to, scope) ?? '')
      const subject = String(resolveExpression(data.subject, scope) ?? '')
      const body = String(resolveExpression(data.body, scope) ?? '')
      if (ctx.testMode) return { output: { simulated: true, to, subject } }
      if (!to) return { output: { skipped: true, reason: 'no recipient' } }
      const blocked = await CrmCommunicationBlockService.isBlocked(
        ctx.workspaceId,
        { email: to, channel: 'EMAIL', legacyOptOut: false },
      )
      if (blocked.ok && blocked.value) {
        return {
          output: {
            skipped: true,
            reason: 'blocked',
            to,
            block: blocked.value.reason,
          },
        }
      }
      try {
        const res = await sendEmail({ to, subject, html: body || '<p></p>' })
        return { output: { messageId: res.id ?? null, to, subject } }
      } catch (cause) {
        throw new Error(
          `sendEmail: ${cause instanceof Error ? cause.message : String(cause)}`,
        )
      }
    }
    case 'draft-email': {
      const to = String(resolveExpression(data.to, scope) ?? '')
      const subject = String(resolveExpression(data.subject, scope) ?? '')
      const body = String(resolveExpression(data.body, scope) ?? '')
      return { output: { drafted: true, to, subject, body } }
    }
    case 'send-whatsapp-template': {
      const phone = String(resolveExpression(data.to, scope) ?? '')
      const variables = data.variables.map((value) =>
        String(resolveExpression(value, scope) ?? ''),
      )
      const text = data.text
        ? String(resolveExpression(data.text, scope) ?? '')
        : ''
      if (ctx.testMode) {
        return { output: { simulated: true, to: phone, variables, text } }
      }
      if (!phone) return { output: { skipped: true, reason: 'no recipient' } }
      const blocked = await CrmCommunicationBlockService.isBlocked(
        ctx.workspaceId,
        { phone, channel: 'WHATSAPP', legacyOptOut: false },
      )
      if (blocked.ok && blocked.value) {
        return {
          output: {
            skipped: true,
            reason: 'blocked',
            to: phone,
            block: blocked.value.reason,
          },
        }
      }
      const sent = await (await crossEngine()).sendWhatsApp({
        workspaceId: ctx.workspaceId,
        source: 'crm_workflow',
        refId: ctx.runId,
        connectionId: data.connectionId,
        phone,
        templateId: data.templateId,
        variables,
        text,
      })
      if (!sent.ok) throw new Error(`sendWhatsApp: ${sent.error.message}`)
      // An opt-out or a closed window skips the send but the flow goes on.
      if (sent.value.status === 'skipped') {
        return {
          output: {
            skipped: true,
            reason: sent.value.reason,
            message: sent.value.message,
          },
        }
      }
      return {
        output: {
          sent: true,
          to: phone,
          providerMessageId: sent.value.providerMessageId,
          mode: sent.value.mode,
        },
      }
    }
    case 'create-ticket': {
      const title = String(resolveExpression(data.title, scope) ?? '').trim()
      const description = data.description
        ? String(resolveExpression(data.description, scope) ?? '')
        : ''
      const phone = data.phone
        ? String(resolveExpression(data.phone, scope) ?? '')
        : ''
      const email = data.email
        ? String(resolveExpression(data.email, scope) ?? '')
        : ''
      if (ctx.testMode) {
        return {
          output: { simulated: true, title, type: data.ticketType, phone },
        }
      }
      if (!title) return { output: { skipped: true, reason: 'no title' } }
      const opened = await (await crossEngine()).openTicket({
        workspaceId: ctx.workspaceId,
        source: 'crm_workflow',
        refId: ctx.runId,
        type: data.ticketType,
        title,
        description,
        phone,
        email,
      })
      if (!opened.ok) throw new Error(`openTicket: ${opened.error.message}`)
      return {
        output: { id: opened.value.ticketId, code: opened.value.code, title },
      }
    }
    case 'iterator': {
      const source = resolveExpression(data.source, scope)
      const items = Array.isArray(source) ? source : []
      return { output: { items: items.length, sample: items.slice(0, 3) } }
    }
    case 'form': {
      // Sinaliza pause. O loop principal cria o step com status PENDING,
      // grava o scope no run e sai.
      const assignee = data.assigneeId
        ? resolveExpression(data.assigneeId, scope)
        : null
      return {
        output: {
          paused: true,
          fields: data.fields.map((f) => f.name),
          title: data.title,
          assigneeId:
            typeof assignee === 'string' && assignee ? assignee : null,
        },
        pause: true,
      }
    }
    default: {
      const { executeAutomationAction } = await automationActions()
      const done = await executeAutomationAction(node, {
        runId: ctx.runId,
        workspaceId: ctx.workspaceId,
        actingUserId: ctx.actingUserId,
        scope,
        testMode: ctx.testMode,
        resolve: (expression) =>
          expression === undefined
            ? ''
            : String(resolveExpression(expression, scope) ?? ''),
      })
      if (!done) throw new Error(`Unknown node type: ${String(data.type)}`)
      return done
    }
  }
}

function delayToMs(amount: number, unit: string): number {
  const factors: Record<string, number> = {
    seconds: 1000,
    minutes: 60_000,
    hours: 3_600_000,
    days: 86_400_000,
  }
  return amount * (factors[unit] ?? 60_000)
}

/* ========================== graph traversal ============================ */

function buildAdjacency(
  definition: CrmWorkflowDefinition,
): Map<string, { target: string; sourceHandle?: string }[]> {
  const adj = new Map<string, { target: string; sourceHandle?: string }[]>()
  for (const edge of definition.edges) {
    const arr = adj.get(edge.source) ?? []
    arr.push({ target: edge.target, sourceHandle: edge.sourceHandle })
    adj.set(edge.source, arr)
  }
  return adj
}

function nextNodes(
  fromId: string,
  branch: string | undefined,
  adj: Map<string, { target: string; sourceHandle?: string }[]>,
  byId: Map<string, CrmWorkflowNode>,
): CrmWorkflowNode[] {
  const candidates = adj.get(fromId) ?? []
  const filtered = branch
    ? candidates.filter((c) => (c.sourceHandle ?? '') === branch)
    : candidates
  return filtered
    .map((c) => byId.get(c.target))
    .filter((n): n is CrmWorkflowNode => Boolean(n))
}

function nodeMap(def: CrmWorkflowDefinition): Map<string, CrmWorkflowNode> {
  const m = new Map<string, CrmWorkflowNode>()
  for (const n of def.nodes) m.set(n.id, n)
  return m
}

function extractRecord(payload: unknown): unknown {
  if (payload && typeof payload === 'object' && 'record' in payload) {
    return (payload as { record: unknown }).record
  }
  return payload
}

/* ============================== entry ================================== */

export async function runCrmWorkflow(
  params: RunCrmWorkflowParams,
): Promise<void> {
  const ctx: RunContext = {
    runId: params.runId,
    workspaceId: params.workspaceId,
    actingUserId: params.actingUserId,
    triggerType: params.triggerType,
    triggerPayload: params.triggerPayload,
    testMode: params.testMode,
    now: params.now ?? systemClock,
    scope: {
      trigger: {
        type: params.triggerType,
        payload: params.triggerPayload,
        record: extractRecord(params.triggerPayload),
      },
      steps: {} as Record<string, unknown>,
    },
  }

  await CrmWorkflowRunRepository.setStatus(params.runId, 'RUNNING')
  const initialQueue = nextNodes(
    'trigger',
    undefined,
    buildAdjacency(params.definition),
    nodeMap(params.definition),
  )
  await processQueue({
    params,
    ctx,
    queue: initialQueue,
    visited: new Set<string>(),
  })
}

/**
 * Retoma um run pausado em um form. `submission` = payload do form. Marca o
 * step do form como COMPLETED, recompõe o scope a partir de `run.state`, e
 * processa a fila de filhos.
 */
export type ResumeCrmWorkflowParams = {
  runId: string
  workspaceId: string
  actingUserId: string
  definition: CrmWorkflowDefinition
  triggerType: CrmWorkflowTriggerType
  triggerPayload: unknown
  /** Step do form que estava em PENDING/WAITING. */
  waitingStepId: string
  /** nodeId do form que pausou (precisa pra encontrar filhos). */
  pausedNodeId: string
  /** Scope completo persistido em run.state. */
  scope: Record<string, unknown>
  submission: Record<string, unknown>
  /** Alias do form (usado em `{{steps.<alias>.output}}`). */
  outputAlias: string
}

export async function resumeCrmWorkflow(
  p: ResumeCrmWorkflowParams,
): Promise<void> {
  const { scope, resume } = splitPausedState(p.scope)
  const ctx: RunContext = {
    runId: p.runId,
    workspaceId: p.workspaceId,
    actingUserId: p.actingUserId,
    triggerType: p.triggerType,
    triggerPayload: p.triggerPayload,
    testMode: false,
    now: systemClock,
    scope: {
      ...scope,
      steps: {
        ...((scope.steps as Record<string, unknown>) ?? {}),
        [p.outputAlias]: { output: p.submission },
      },
    },
  }

  await CrmWorkflowRunRepository.updateStep(p.waitingStepId, {
    status: 'COMPLETED',
    output: p.submission as Prisma.InputJsonValue,
    finishedAt: new Date(),
  })
  await CrmWorkflowRunRepository.clearPause(p.runId)
  await CrmWorkflowRunRepository.setStatus(p.runId, 'RUNNING')

  const adj = buildAdjacency(p.definition)
  const byId = nodeMap(p.definition)
  const queue = [
    ...nextNodes(p.pausedNodeId, undefined, adj, byId),
    ...pendingNodes(resume, byId),
  ]
  const visited = new Set<string>([...(resume?.visited ?? []), p.pausedNodeId])
  await processQueue({
    params: {
      runId: p.runId,
      workspaceId: p.workspaceId,
      actingUserId: p.actingUserId,
      definition: p.definition,
      triggerType: p.triggerType,
      triggerPayload: p.triggerPayload,
      testMode: false,
    },
    ctx,
    queue,
    visited,
  })
}

async function processQueue(args: {
  params: RunCrmWorkflowParams
  ctx: RunContext
  queue: CrmWorkflowNode[]
  visited: Set<string>
  /** A rerun: steps already done (reused) or failed (retried in place). */
  prior?: Map<string, StepOutcome>
}): Promise<void> {
  const { params, ctx, queue, visited, prior } = args
  const byId = nodeMap(params.definition)
  const adj = buildAdjacency(params.definition)
  let failed = false
  let firstError: string | null = null
  let paused = false
  let endOutcome: string | null = null

  while (queue.length > 0) {
    const node = queue.shift()
    if (!node) break
    if (visited.has(node.id)) continue
    visited.add(node.id)

    if (!ctx.testMode) {
      const decision = await checkGate(params.runId)
      if (decision === 'cancel') {
        await CrmWorkflowRunRepository.clearPause(params.runId)
        await CrmWorkflowRunRepository.setStatus(params.runId, 'CANCELED', {
          error: 'Automação cancelada',
          finishedAt: new Date(),
        })
        return
      }
      if (decision === 'hold') {
        queue.unshift(node)
        visited.delete(node.id)
        await holdRunningRun(params.runId, pausedState(ctx, queue, visited))
        return
      }
    }

    // Rerun: a step that already finished is not executed again.
    const done = prior?.get(node.id)
    if (done && (done.status === 'COMPLETED' || done.status === 'SKIPPED')) {
      const alias = node.data.outputAlias ?? node.id
      ;(ctx.scope.steps as Record<string, unknown>)[alias] = {
        output: done.output,
      }
      const out = (done.output ?? {}) as { passes?: boolean; branch?: string }
      if (node.data.type === 'filter') {
        if (done.status === 'COMPLETED' && out.passes !== false) {
          queue.push(...nextNodes(node.id, undefined, adj, byId))
        }
        continue
      }
      if (node.data.type === 'end-automation') {
        endOutcome =
          (done.output as { outcome?: string } | null)?.outcome ?? null
        queue.length = 0
        break
      }
      queue.push(...nextNodes(node.id, out.branch, adj, byId))
      continue
    }

    const retried = done?.status === 'FAILED' ? done : null
    let stepId: string | null
    if (retried) {
      await CrmWorkflowRunRepository.updateStep(retried.id, {
        status: 'RUNNING',
        error: null,
        attempts: retried.attempts + 1,
        startedAt: new Date(),
        finishedAt: null,
      })
      stepId = retried.id
    } else {
      const step = await CrmWorkflowRunRepository.createStep({
        runId: params.runId,
        nodeId: node.id,
        nodeType: node.data.type,
        status: 'RUNNING',
        input: ctx.scope.steps as Prisma.InputJsonValue,
      })
      stepId = step.ok ? step.value.id : null
    }
    const startedAt = new Date()

    try {
      const result = await executeNode(node, ctx)
      const alias = node.data.outputAlias ?? node.id

      // Form node: pausa o run e sai. Não enfileira filhos — eles entram no resume.
      if (result.pause && stepId) {
        await CrmWorkflowRunRepository.updateStep(stepId, {
          status: 'PENDING',
          output: result.output as Prisma.InputJsonValue,
          startedAt,
        })
        await CrmWorkflowRunRepository.pause(params.runId, {
          state: pausedState(ctx, queue, visited),
          waitingStepId: stepId,
        })
        await CrmWorkflowRunRepository.setStatus(params.runId, 'WAITING')
        paused = true
        const waiting = result.output as {
          title?: string
          assigneeId?: string | null
        }
        await notifyRunOutcome(params, {
          kind: 'waiting',
          stepId,
          formTitle: waiting.title ?? 'Formulário',
          assigneeId: waiting.assigneeId ?? null,
        })
        break
      }

      // Delay step: persist the run and hand it to a delayed job. Nothing
      // is held in memory, so a 1-day delay survives restarts and deploys.
      if (result.delayMs !== undefined) {
        if (!stepId) throw new Error('delay: the step row could not be created')
        const resumeAt = new Date(ctx.now().getTime() + result.delayMs)
        const output = {
          delayMs: result.delayMs,
          resumeAt: resumeAt.toISOString(),
        }
        ;(ctx.scope.steps as Record<string, unknown>)[alias] = { output }
        await CrmWorkflowRunRepository.updateStep(stepId, {
          status: 'RUNNING',
          output,
          startedAt,
        })
        await CrmWorkflowRunRepository.pause(params.runId, {
          state: pausedState(ctx, queue, visited),
          waitingStepId: stepId,
        })
        await CrmWorkflowRunRepository.setStatus(params.runId, 'WAITING')
        try {
          await enqueueCrmWorkflowResume(
            { runId: params.runId, stepId },
            result.delayMs,
          )
        } catch (cause) {
          await CrmWorkflowRunRepository.clearPause(params.runId)
          throw new Error(
            `delay: ${cause instanceof Error ? cause.message : String(cause)}`,
          )
        }
        paused = true
        break
      }

      ;(ctx.scope.steps as Record<string, unknown>)[alias] = {
        output: result.output,
      }

      if (node.data.type === 'filter') {
        const passes = (result.output as { passes?: boolean }).passes ?? false
        if (stepId) {
          await CrmWorkflowRunRepository.updateStep(stepId, {
            status: passes ? 'COMPLETED' : 'SKIPPED',
            output: result.output as Prisma.InputJsonValue,
            startedAt,
            finishedAt: new Date(),
          })
        }
        if (passes) queue.push(...nextNodes(node.id, undefined, adj, byId))
        continue
      }

      if (stepId) {
        await CrmWorkflowRunRepository.updateStep(stepId, {
          status: stepStatusOf(result.output),
          output: result.output as Prisma.InputJsonValue,
          startedAt,
          finishedAt: new Date(),
        })
      }
      if (result.end) {
        endOutcome = result.end.outcome
        queue.length = 0
        break
      }
      queue.push(...nextNodes(node.id, result.sourceHandle, adj, byId))
    } catch (cause) {
      failed = true
      const message = safeErrorMessage(cause)
      firstError = firstError ?? message
      if (stepId) {
        await CrmWorkflowRunRepository.updateStep(stepId, {
          status: 'FAILED',
          error: message,
          startedAt,
          finishedAt: new Date(),
        })
      }
    }
  }

  if (paused) return // status já foi setado pra WAITING.

  const all = await loadRunSteps(params.runId)
  const status = all
    ? finalRunStatus(all, failed)
    : failed
      ? 'FAILED'
      : 'COMPLETED'
  await CrmWorkflowRunRepository.setStatus(params.runId, status, {
    error: firstError,
    finishedAt: new Date(),
    outcome: endOutcome,
  })
  if (failed) {
    await notifyRunOutcome(params, { kind: 'failed', error: firstError })
  }
  if (!ctx.testMode) {
    const workflow = await CrmWorkflowRunRepository.findRunWorkflow(
      params.runId,
    )
    await recordRunTimeline({
      workspaceId: params.workspaceId,
      runId: params.runId,
      workflowName:
        workflow.ok && workflow.value ? workflow.value.name : 'Automação',
      triggerType: ctx.triggerType,
      triggerPayload: ctx.triggerPayload,
      status,
      outcome: endOutcome,
      error: firstError,
    })
  }
}

type RunOutcome =
  | { kind: 'failed'; error: string | null }
  | {
      kind: 'waiting'
      stepId: string
      formTitle: string
      assigneeId: string | null
    }

/**
 * In-app notice for a run that failed or paused on a form. Never throws (the
 * emitter swallows errors). In test mode the person who pressed "Run" is the
 * actor and already sees the result on screen, so they are not notified.
 */
async function notifyRunOutcome(
  params: RunCrmWorkflowParams,
  outcome: RunOutcome,
): Promise<void> {
  const workflow = await CrmWorkflowRunRepository.findRunWorkflow(params.runId)
  if (!workflow.ok || !workflow.value) return
  const actorId = params.testMode ? params.actingUserId : null

  if (outcome.kind === 'failed') {
    await notifyCrmWorkflowFailed({
      workspaceId: params.workspaceId,
      workflow: workflow.value,
      runId: params.runId,
      error: outcome.error,
      actorId,
    })
    return
  }
  await notifyCrmWorkflowWaiting({
    workspaceId: params.workspaceId,
    workflow: workflow.value,
    stepId: outcome.stepId,
    formTitle: outcome.formTitle,
    assigneeId: outcome.assigneeId,
    actorId,
  })
}

/* ======================= pause / resume state ========================== */

/** Key of `run.state` holding what a resume needs besides the scope. */
const RESUME_KEY = '$resume'

type ResumeState = {
  /** Nodes still queued (other branches) when the run paused. */
  queue: string[]
  visited: string[]
  workspaceId: string
  actingUserId: string
  triggerType: CrmWorkflowTriggerType
}

function pausedState(
  ctx: RunContext,
  queue: CrmWorkflowNode[],
  visited: Set<string>,
): Prisma.InputJsonValue {
  const resume: ResumeState = {
    queue: queue.map((n) => n.id),
    visited: [...visited],
    workspaceId: ctx.workspaceId,
    actingUserId: ctx.actingUserId,
    triggerType: ctx.triggerType,
  }
  return { ...ctx.scope, [RESUME_KEY]: resume } as Prisma.InputJsonValue
}

/** Splits `run.state` into the expression scope and the resume info (absent
 * in runs paused before the info was stored). */
function splitPausedState(state: Record<string, unknown>): {
  scope: Record<string, unknown>
  resume: ResumeState | null
} {
  const { [RESUME_KEY]: resume, ...scope } = state
  return { scope, resume: (resume as ResumeState | undefined) ?? null }
}

function pendingNodes(
  resume: ResumeState | null,
  byId: Map<string, CrmWorkflowNode>,
): CrmWorkflowNode[] {
  return (resume?.queue ?? [])
    .map((id) => byId.get(id))
    .filter((n): n is CrmWorkflowNode => Boolean(n))
}

export type CrmWorkflowDelayOutcome =
  | 'resumed'
  | 'rescheduled'
  | 'stale'
  | 'failed'

/**
 * Continues a run paused on a delay step, called by the `crm-workflow-delay`
 * job. Idempotent: a run that is no longer waiting on this step (canceled,
 * already resumed) is left alone ("stale"). A job that fires before the
 * stored `resumeAt` (clock skew) is scheduled again for the remaining time.
 * Throws only on database errors, so BullMQ retries.
 */
export async function resumeCrmWorkflowAfterDelay(
  payload: { runId: string; stepId: string },
  clock: () => Date = systemClock,
): Promise<CrmWorkflowDelayOutcome> {
  const { runId, stepId } = payload
  const found = await CrmWorkflowRunRepository.findById(runId)
  if (!found.ok) throw new Error(`crm workflow delay: ${found.error.message}`)
  const run = found.value
  if (run?.status !== 'WAITING' || run.waitingStepId !== stepId) {
    return 'stale'
  }
  const step = run.steps.find((s) => s.id === stepId)
  if (step?.nodeType !== 'delay' || !run.state) return 'stale'

  const decision = await checkGate(runId)
  if (decision === 'cancel') return 'stale'
  if (decision === 'hold') {
    await holdDelayedRun(runId)
    return 'stale'
  }

  const output = (step.output ?? {}) as { delayMs?: number; resumeAt?: string }
  const now = clock()
  const resumeAtMs = output.resumeAt ? Date.parse(output.resumeAt) : Number.NaN
  if (resumeAtMs > now.getTime()) {
    await enqueueCrmWorkflowResume(payload, resumeAtMs - now.getTime())
    return 'rescheduled'
  }

  const { scope, resume } = splitPausedState(
    run.state as Record<string, unknown>,
  )
  const version = await CrmWorkflowVersionRepository.findById(run.versionId)
  if (!version.ok) {
    throw new Error(`crm workflow delay: ${version.error.message}`)
  }
  if (!resume || !version.value) {
    const error = 'Não foi possível retomar a execução após o atraso.'
    await CrmWorkflowRunRepository.updateStep(stepId, {
      status: 'FAILED',
      error,
      finishedAt: now,
    })
    await CrmWorkflowRunRepository.clearPause(runId)
    await CrmWorkflowRunRepository.setStatus(runId, 'FAILED', {
      error,
      finishedAt: now,
    })
    return 'failed'
  }

  // The job and the overdue sweep can both fire: only one takes the run.
  if (!(await claimWaitingRun(runId, stepId))) return 'stale'

  const definition = parseCrmWorkflowDefinition(version.value.definition)
  await CrmWorkflowRunRepository.updateStep(stepId, {
    status: 'COMPLETED',
    output: { ...output, resumedAt: now.toISOString() },
    finishedAt: now,
  })
  await CrmWorkflowRunRepository.clearPause(runId)
  await CrmWorkflowRunRepository.setStatus(runId, 'RUNNING')

  const params: RunCrmWorkflowParams = {
    runId,
    workspaceId: resume.workspaceId,
    actingUserId: resume.actingUserId,
    definition,
    triggerType: resume.triggerType,
    triggerPayload: run.triggerPayload,
    testMode: false,
    now: clock,
  }
  const byId = nodeMap(definition)
  await processQueue({
    params,
    ctx: {
      runId,
      workspaceId: resume.workspaceId,
      actingUserId: resume.actingUserId,
      triggerType: resume.triggerType,
      triggerPayload: run.triggerPayload,
      testMode: false,
      now: clock,
      scope,
    },
    queue: [
      ...nextNodes(step.nodeId, undefined, buildAdjacency(definition), byId),
      ...pendingNodes(resume, byId),
    ],
    visited: new Set(resume.visited),
  })
  return 'resumed'
}

/**
 * Continues a run a pause held between two steps (policy HOLD), from the queue
 * saved in `run.state`. Idempotent: a run no longer held is left alone.
 */
export async function resumeCrmWorkflowHeld(
  runId: string,
  clock: () => Date = systemClock,
): Promise<'resumed' | 'stale' | 'failed'> {
  const found = await CrmWorkflowRunRepository.findById(runId)
  if (!found.ok) throw new Error(`crm workflow resume: ${found.error.message}`)
  const run = found.value
  if (run?.status !== 'WAITING' || !run.held || !run.state) return 'stale'
  if (!(await claimWaitingRun(runId, null))) return 'stale'

  const { scope, resume } = splitPausedState(
    run.state as Record<string, unknown>,
  )
  const version = await CrmWorkflowVersionRepository.findById(run.versionId)
  if (!version.ok)
    throw new Error(`crm workflow resume: ${version.error.message}`)
  if (!resume || !version.value) {
    await CrmWorkflowRunRepository.setStatus(runId, 'FAILED', {
      error: 'Não foi possível retomar a execução depois da pausa.',
      finishedAt: clock(),
    })
    return 'failed'
  }
  const definition = parseCrmWorkflowDefinition(version.value.definition)
  const byId = nodeMap(definition)
  await processQueue({
    params: {
      runId,
      workspaceId: resume.workspaceId,
      actingUserId: resume.actingUserId,
      definition,
      triggerType: resume.triggerType,
      triggerPayload: run.triggerPayload,
      testMode: false,
      now: clock,
    },
    ctx: {
      runId,
      workspaceId: resume.workspaceId,
      actingUserId: resume.actingUserId,
      triggerType: resume.triggerType,
      triggerPayload: run.triggerPayload,
      testMode: false,
      now: clock,
      scope,
    },
    queue: pendingNodes(resume, byId),
    visited: new Set(resume.visited),
  })
  return 'resumed'
}

/**
 * Reruns a FAILED run from its failed step: steps that completed are reused
 * (their output rebuilds the scope, nothing is sent twice), the failed one is
 * retried in place and the rest of the graph follows.
 */
export async function rerunCrmWorkflow(
  params: Omit<RunCrmWorkflowParams, 'testMode'>,
  steps: StepOutcome[],
): Promise<void> {
  const ctx: RunContext = {
    runId: params.runId,
    workspaceId: params.workspaceId,
    actingUserId: params.actingUserId,
    triggerType: params.triggerType,
    triggerPayload: params.triggerPayload,
    testMode: false,
    now: params.now ?? systemClock,
    scope: {
      trigger: {
        type: params.triggerType,
        payload: params.triggerPayload,
        record: extractRecord(params.triggerPayload),
      },
      steps: {} as Record<string, unknown>,
    },
  }
  await CrmWorkflowRunRepository.setStatus(params.runId, 'RUNNING')
  await processQueue({
    params: { ...params, testMode: false },
    ctx,
    queue: nextNodes(
      'trigger',
      undefined,
      buildAdjacency(params.definition),
      nodeMap(params.definition),
    ),
    visited: new Set<string>(),
    prior: new Map(steps.map((step) => [step.nodeId, step])),
  })
}
