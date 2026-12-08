import type { CrmLead, CrmLeadTemperature } from '@prisma/client'
import { auditMutation } from '@/lib/axiom/audit'
import { isClosedLeadStage, isStageAfter } from '@/src/lib/crm-funnel'
import { contactOf } from '@/src/lib/crm-workflow/subject'
import { prisma } from '@/src/lib/prisma'
import { CrmLeadRepository } from '@/src/repositories/crm-lead.repository'
import { CrmLeadSignalRepository } from '@/src/repositories/crm-lead-signal.repository'
import { CrmLeadStageEventRepository } from '@/src/repositories/crm-lead-stage-event.repository'
import type { CrmWorkflowNode } from '@/src/schemas/crm-workflow.schema'
import { CrmOpportunityOwnerService } from './crm-opportunity-owner.service'
import { CrmPipelineService } from './crm-pipeline.service'
import { CrmSettingsService } from './crm-settings.service'
import { emitNotification } from './notification-emitter'

/**
 * Executors of the automation actions that act on a lead, a conversation, a
 * list, a task or a person to notify. The runner calls `executeAutomationAction`
 * for every node type it does not run itself. Each one is idempotent per
 * run + node (`runKey`): running the same step twice (a retry, a rerun from the
 * failed step) never duplicates its effect. A gate (no lead, a limit, a closed
 * stage) comes back `skipped`, not as an error.
 */

export interface ActionContext {
  runId: string
  workspaceId: string
  actingUserId: string
  /** Expression scope (`trigger`, `steps`). */
  scope: Record<string, unknown>
  testMode: boolean
  resolve: (expression: string | undefined) => string
}

export interface ActionResult {
  output: Record<string, unknown>
  /** Set by the end node: the run stops here with this outcome. */
  end?: { outcome: string }
}

const DAY_MS = 24 * 60 * 60 * 1000
const UNIT_MS = { minutes: 60_000, hours: 3_600_000, days: DAY_MS } as const
const WORKFLOW_RULE = 'workflow'
const STAGE_EVENT = 'WORKFLOW_ACTION'

export const AUTOMATION_ACTION_TYPES = [
  'add-to-list',
  'remove-from-list',
  'change-score',
  'change-classification',
  'change-stage',
  'start-ai-attendance',
  'handoff-to-human',
  'create-opportunity',
  'create-task',
  'notify',
  'end-automation',
] as const

const skip = (reason: string, extra: Record<string, unknown> = {}) => ({
  output: { skipped: true, reason, ...extra },
})

const runKey = (ctx: ActionContext, node: CrmWorkflowNode) =>
  `${ctx.runId}:${node.id}`

function triggerRecord(ctx: ActionContext): Record<string, unknown> | null {
  const trigger = ctx.scope.trigger as { record?: unknown } | undefined
  const record = trigger?.record
  return record && typeof record === 'object'
    ? (record as Record<string, unknown>)
    : null
}

/** The lead the action works on: the explicit one, the record, or its contact. */
async function resolveLead(
  ctx: ActionContext,
  leadExpression: string | undefined,
): Promise<CrmLead | null> {
  const record = triggerRecord(ctx)
  const explicit = ctx.resolve(leadExpression).trim()
  const trigger = ctx.scope.trigger as { payload?: { entityType?: string } }
  const recordIsLead = trigger?.payload?.entityType === 'lead'
  const id = explicit || (recordIsLead ? String(record?.id ?? '') : '')
  if (id) {
    const found = await CrmLeadRepository.findById(id, ctx.workspaceId)
    return found.ok ? found.value : null
  }
  const contact = contactOf(record)
  const ids = await CrmLeadSignalRepository.findOpenLeadIds(ctx.workspaceId, {
    email: contact.email ?? undefined,
    phone: contact.phone ?? undefined,
    personId: contact.personId,
  })
  if (!ids.ok || ids.value.length === 0) return null
  const found = await CrmLeadRepository.findById(ids.value[0], ctx.workspaceId)
  return found.ok ? found.value : null
}

/** Latest WhatsApp conversation of the lead's phone, matched on the last 8 digits. */
async function findConversation(workspaceId: string, lead: CrmLead) {
  const tail = lead.phones
    .map((phone) => phone.replace(/\D/g, ''))
    .find((digits) => digits.length >= 8)
    ?.slice(-8)
  if (!tail) return null
  return prisma.whatsAppConversation.findFirst({
    where: {
      workspaceId,
      deletedAt: null,
      contact: { waId: { endsWith: tail } },
    },
    orderBy: { lastMessageAt: 'desc' },
  })
}

const norm = (value: string) => value.trim().toLowerCase()

async function listAction(
  node: CrmWorkflowNode,
  ctx: ActionContext,
): Promise<ActionResult> {
  const data = node.data
  if (data.type !== 'add-to-list' && data.type !== 'remove-from-list') {
    return skip('wrong-node')
  }
  const record = triggerRecord(ctx)
  const contact = contactOf(record)
  const email = norm(ctx.resolve(data.email) || contact.email || '')
  const phone = (ctx.resolve(data.phone) || contact.phone || '').trim()
  if (!email && !phone) return skip('no-contact')
  if (ctx.testMode) {
    return { output: { simulated: true, listId: data.listId, email, phone } }
  }
  const list = await prisma.crmMailingList.findFirst({
    where: { id: data.listId, workspaceId: ctx.workspaceId, deletedAt: null },
    select: { id: true, name: true },
  })
  if (!list) return skip('list-not-found', { listId: data.listId })

  const where = {
    mailingListId: list.id,
    OR: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])],
  }
  const existing = await prisma.crmMailingListMember.findFirst({ where })
  if (data.type === 'add-to-list') {
    if (existing) {
      return { output: { listId: list.id, list: list.name, already: true } }
    }
    await prisma.crmMailingListMember.create({
      data: {
        mailingListId: list.id,
        email: email || undefined,
        phone: phone || undefined,
        name: ctx.resolve(data.name) || contact.name || undefined,
        personId: contact.personId ?? undefined,
      },
    })
    return { output: { listId: list.id, list: list.name, added: true } }
  }
  if (!existing) {
    return { output: { listId: list.id, list: list.name, absent: true } }
  }
  await prisma.crmMailingListMember.delete({ where: { id: existing.id } })
  return { output: { listId: list.id, list: list.name, removed: true } }
}

async function scoreAction(
  node: CrmWorkflowNode,
  ctx: ActionContext,
): Promise<ActionResult> {
  const data = node.data
  if (data.type !== 'change-score') return skip('wrong-node')
  const lead = await resolveLead(ctx, data.leadId)
  if (!lead) return skip('no-lead')
  const delta =
    data.mode === 'set'
      ? data.points - lead.score
      : data.mode === 'subtract'
        ? -data.points
        : data.points
  const after = Math.max(0, lead.score + delta)
  if (ctx.testMode) {
    return { output: { simulated: true, before: lead.score, after } }
  }
  const eventKey = runKey(ctx, node)
  const done = await prisma.crmLeadScoreEvent.findFirst({
    where: { leadId: lead.id, ruleId: WORKFLOW_RULE, eventKey },
    select: { id: true },
  })
  if (done) return { output: { already: true, before: lead.score, after } }
  await prisma.$transaction([
    prisma.crmLeadScoreEvent.create({
      data: {
        workspaceId: ctx.workspaceId,
        leadId: lead.id,
        ruleId: WORKFLOW_RULE,
        eventKey,
        points: after - lead.score,
      },
    }),
    prisma.crmLead.update({
      where: { id: lead.id },
      data: { score: after },
    }),
  ])
  return {
    output: { leadId: lead.id, before: lead.score, after, mode: data.mode },
  }
}

async function classificationAction(
  node: CrmWorkflowNode,
  ctx: ActionContext,
): Promise<ActionResult> {
  const data = node.data
  if (data.type !== 'change-classification') return skip('wrong-node')
  const lead = await resolveLead(ctx, data.leadId)
  if (!lead) return skip('no-lead')
  const temperature: CrmLeadTemperature = data.temperature
  if (ctx.testMode) {
    return {
      output: { simulated: true, from: lead.temperature, to: temperature },
    }
  }
  if (lead.temperature === temperature && lead.temperatureManual) {
    return { output: { already: true, temperature } }
  }
  await prisma.crmLead.update({
    where: { id: lead.id },
    data: { temperature, temperatureManual: true },
  })
  return {
    output: { leadId: lead.id, from: lead.temperature, to: temperature },
  }
}

async function stageAction(
  node: CrmWorkflowNode,
  ctx: ActionContext,
): Promise<ActionResult> {
  const data = node.data
  if (data.type !== 'change-stage') return skip('wrong-node')
  const lead = await resolveLead(ctx, data.leadId)
  if (!lead) return skip('no-lead')
  const target = data.stage
  if (isClosedLeadStage(lead.stage)) return skip('lead-closed')
  if (!isStageAfter(target, lead.stage)) return skip('not-forward')
  if (isClosedLeadStage(target)) return skip('requires-confirmation')

  const settings = await CrmSettingsService.resolve(ctx.workspaceId)
  if (!settings.ok) throw new Error(settings.error.message)
  if (!settings.value.funnelAutomationEnabled)
    return skip('automation-disabled')
  if (isStageAfter(target, settings.value.funnelAutomationMaxStage)) {
    return skip('beyond-max-stage')
  }
  if (ctx.testMode) {
    return { output: { simulated: true, from: lead.stage, to: target } }
  }
  const refId = runKey(ctx, node)
  const done = await CrmLeadStageEventRepository.findAutomaticByKey(
    lead.id,
    STAGE_EVENT,
    refId,
  )
  if (done.ok && done.value) return skip('already-applied')
  const recent = await CrmLeadStageEventRepository.countAutomaticSince(
    lead.id,
    new Date(Date.now() - DAY_MS),
  )
  if (
    recent.ok &&
    recent.value >= settings.value.funnelAutomationMaxPerLeadPerDay
  ) {
    return skip('daily-limit')
  }
  const moved = await CrmLeadRepository.moveStage(
    lead.id,
    { stage: target },
    {
      mode: 'AUTOMATIC',
      event: STAGE_EVENT,
      source: 'workflow',
      refId,
      actorId: null,
    },
  )
  if (!moved.ok) throw new Error(moved.error.message)
  return { output: { leadId: lead.id, from: lead.stage, to: target } }
}

async function aiAttendanceAction(
  node: CrmWorkflowNode,
  ctx: ActionContext,
): Promise<ActionResult> {
  const data = node.data
  if (data.type !== 'start-ai-attendance') return skip('wrong-node')
  const lead = await resolveLead(ctx, data.leadId)
  if (!lead) return skip('no-lead')
  const conversation = await findConversation(ctx.workspaceId, lead)
  if (!conversation) return skip('no-conversation')
  if (ctx.testMode)
    return { output: { simulated: true, conversationId: conversation.id } }
  if (conversation.aiActive) {
    return { output: { already: true, conversationId: conversation.id } }
  }
  await prisma.whatsAppConversation.update({
    where: { id: conversation.id },
    data: { aiActive: true, aiHandoff: false },
  })
  return { output: { conversationId: conversation.id, aiActive: true } }
}

async function handoffAction(
  node: CrmWorkflowNode,
  ctx: ActionContext,
): Promise<ActionResult> {
  const data = node.data
  if (data.type !== 'handoff-to-human') return skip('wrong-node')
  const lead = await resolveLead(ctx, data.leadId)
  if (!lead) return skip('no-lead')
  const conversation = await findConversation(ctx.workspaceId, lead)
  if (!conversation) return skip('no-conversation')
  if (ctx.testMode)
    return { output: { simulated: true, conversationId: conversation.id } }
  await prisma.whatsAppConversation.update({
    where: { id: conversation.id },
    data: {
      aiActive: false,
      aiHandoff: true,
      ...(data.assigneeId ? { assignedUserId: data.assigneeId } : {}),
      ...(data.teamId ? { teamId: data.teamId } : {}),
    },
  })
  const recipients = data.assigneeId
    ? [data.assigneeId]
    : data.teamId
      ? await teamMemberIds(data.teamId)
      : []
  await emitNotification({
    workspaceId: ctx.workspaceId,
    recipients,
    kind: 'CRM_WORKFLOW_NOTICE',
    title: 'Atendimento encaminhado para você',
    body:
      data.note ||
      `A conversa com ${lead.name} foi passada para atendimento humano.`,
    path: `/zap?conversation=${conversation.id}`,
    dedupeKey: `wf-handoff:${runKey(ctx, node)}`,
  })
  return {
    output: {
      conversationId: conversation.id,
      aiActive: false,
      assigneeId: data.assigneeId ?? null,
      teamId: data.teamId ?? null,
    },
  }
}

async function teamMemberIds(teamId: string): Promise<string[]> {
  const members = await prisma.whatsAppTeamMember.findMany({
    where: { teamId },
    select: { userId: true },
  })
  return members.map((member) => member.userId)
}

async function opportunityAction(
  node: CrmWorkflowNode,
  ctx: ActionContext,
): Promise<ActionResult> {
  const data = node.data
  if (data.type !== 'create-opportunity') return skip('wrong-node')
  const name = ctx.resolve(data.name).trim()
  if (!name) return skip('no-name')
  const lead = await resolveLead(ctx, data.leadId)
  const amountText = ctx.resolve(data.amount)
  const amount = amountText ? Number(amountText) : undefined
  if (ctx.testMode) return { output: { simulated: true, name } }

  const source = `workflow:${runKey(ctx, node)}`
  const existing = await prisma.crmOpportunity.findFirst({
    where: { workspaceId: ctx.workspaceId, source, deletedAt: null },
    select: { id: true },
  })
  if (existing) return { output: { already: true, id: existing.id } }

  const stage = await CrmPipelineService.resolveDefaultStage(ctx.workspaceId)
  if (!stage.ok) throw new Error(stage.error.message)
  const routed = await CrmOpportunityOwnerService.routeForCreate({
    workspaceId: ctx.workspaceId,
    ownerId: data.ownerId,
    companyId: lead?.companyId ?? null,
    productIds: data.productId ? [data.productId] : [],
  })
  const ownerId = data.ownerId || routed?.ownerId || lead?.ownerId || undefined
  const created = await prisma.crmOpportunity.create({
    data: {
      workspaceId: ctx.workspaceId,
      createdById: ctx.actingUserId,
      name: name.slice(0, 200),
      amount: Number.isFinite(amount) ? amount : undefined,
      pipelineId: stage.value.pipelineId,
      stageId: stage.value.stageId,
      productId: data.productId || undefined,
      leadId: lead?.id,
      companyId: lead?.companyId ?? undefined,
      ownerId,
      source,
      position: await prisma.crmOpportunity.count({
        where: { stageId: stage.value.stageId, deletedAt: null },
      }),
    },
  })
  if (routed && !data.ownerId) {
    CrmOpportunityOwnerService.notifyRouted({
      workspaceId: ctx.workspaceId,
      opportunity: { id: created.id, name: created.name },
      routed,
      actorId: ctx.actingUserId,
    })
  }
  auditMutation({
    entity: 'crm_opportunity',
    action: 'create',
    actorId: null,
    targetId: created.id,
    meta: { workspaceId: ctx.workspaceId, via: 'workflow', runId: ctx.runId },
  })
  return {
    output: { id: created.id, name: created.name, ownerId: ownerId ?? null },
  }
}

async function taskAction(
  node: CrmWorkflowNode,
  ctx: ActionContext,
): Promise<ActionResult> {
  const data = node.data
  if (data.type !== 'create-task') return skip('wrong-node')
  const title = ctx.resolve(data.title).trim()
  if (!title) return skip('no-title')
  const lead = await resolveLead(ctx, data.leadId)
  const contact = contactOf(triggerRecord(ctx))
  const dueDate = new Date(Date.now() + data.dueIn * UNIT_MS[data.dueUnit])
  const assigneeId =
    data.assigneeId === 'owner' || !data.assigneeId
      ? (lead?.ownerId ?? contact.ownerId ?? undefined)
      : data.assigneeId
  if (ctx.testMode) {
    return {
      output: {
        simulated: true,
        title,
        kind: data.kind,
        dueDate: dueDate.toISOString(),
      },
    }
  }
  const marker = `[workflow:${runKey(ctx, node)}]`
  const body = [ctx.resolve(data.body), marker].filter(Boolean).join('\n\n')
  const existing = await prisma.crmTask.findFirst({
    where: { workspaceId: ctx.workspaceId, body: { contains: marker } },
    select: { id: true },
  })
  if (existing) return { output: { already: true, id: existing.id } }
  const created = await prisma.crmTask.create({
    data: {
      workspaceId: ctx.workspaceId,
      createdById: ctx.actingUserId,
      title: title.slice(0, 200),
      body,
      kind: data.kind,
      dueDate,
      assigneeId,
      leadId: lead?.id,
      personId: contact.personId ?? undefined,
      position: await prisma.crmTask.count({
        where: { workspaceId: ctx.workspaceId, deletedAt: null },
      }),
    },
  })
  return {
    output: {
      id: created.id,
      title: created.title,
      kind: data.kind,
      dueDate: dueDate.toISOString(),
      assigneeId: assigneeId ?? null,
    },
  }
}

async function notifyAction(
  node: CrmWorkflowNode,
  ctx: ActionContext,
): Promise<ActionResult> {
  const data = node.data
  if (data.type !== 'notify') return skip('wrong-node')
  const title = ctx.resolve(data.title).trim()
  const body = ctx.resolve(data.body).trim()
  const lead = await resolveLead(ctx, data.leadId)
  const contact = contactOf(triggerRecord(ctx))
  const recipients =
    data.audience === 'USER'
      ? [data.userId]
      : data.audience === 'TEAM'
        ? data.teamId
          ? await teamMemberIds(data.teamId)
          : []
        : [lead?.ownerId ?? contact.ownerId]
  const targets = recipients.filter((id): id is string => Boolean(id))
  if (targets.length === 0) return skip('no-recipient')
  if (ctx.testMode)
    return { output: { simulated: true, recipients: targets, title } }
  const created = await emitNotification({
    workspaceId: ctx.workspaceId,
    recipients: targets,
    kind: 'CRM_WORKFLOW_NOTICE',
    title: title || 'Aviso de automação',
    body,
    path: lead ? `/crm/leads?record=${lead.id}` : undefined,
    dedupeKey: `wf-notify:${runKey(ctx, node)}`,
  })
  return { output: { recipients: targets, notified: created } }
}

/** Runs an action node; `null` means the type is not one of these actions. */
export async function executeAutomationAction(
  node: CrmWorkflowNode,
  ctx: ActionContext,
): Promise<ActionResult | null> {
  switch (node.data.type) {
    case 'add-to-list':
    case 'remove-from-list':
      return listAction(node, ctx)
    case 'change-score':
      return scoreAction(node, ctx)
    case 'change-classification':
      return classificationAction(node, ctx)
    case 'change-stage':
      return stageAction(node, ctx)
    case 'start-ai-attendance':
      return aiAttendanceAction(node, ctx)
    case 'handoff-to-human':
      return handoffAction(node, ctx)
    case 'create-opportunity':
      return opportunityAction(node, ctx)
    case 'create-task':
      return taskAction(node, ctx)
    case 'notify':
      return notifyAction(node, ctx)
    case 'end-automation':
      return {
        output: { ended: true, outcome: node.data.outcome },
        end: { outcome: node.data.outcome },
      }
    default:
      return null
  }
}
