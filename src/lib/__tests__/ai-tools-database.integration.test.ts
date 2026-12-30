import { createId } from '@paralleldrive/cuid2'
import type { AiActionKind, Prisma } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'
import { fakeEmbedding } from '@/src/__tests__/factories/ai-knowledge.factory'
import { seedWhatsAppThread } from '@/src/__tests__/factories/ai-quality.factory'
import { seedAiSkill } from '@/src/__tests__/factories/ai-skill-memory.factory'
import { seedCrmCampaign } from '@/src/__tests__/factories/crm-campaign.factory'
import { seedCrmCompany } from '@/src/__tests__/factories/crm-company.factory'
import { seedCrmCompetitor } from '@/src/__tests__/factories/crm-competitor.factory'
import { seedCrmMailingList } from '@/src/__tests__/factories/crm-email-marketing.factory'
import { seedCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { seedCrmNote } from '@/src/__tests__/factories/crm-note.factory'
import { seedCrmOpportunity } from '@/src/__tests__/factories/crm-opportunity.factory'
import { seedCrmPerson } from '@/src/__tests__/factories/crm-person.factory'
import {
  seedCrmPipeline,
  seedCrmPipelineStage,
} from '@/src/__tests__/factories/crm-pipeline.factory'
import { seedCrmTask } from '@/src/__tests__/factories/crm-task.factory'
import { seedDocument } from '@/src/__tests__/factories/document-backend.factory'
import { seedAiActionConnector } from '@/src/__tests__/factories/nov-ai-actions.factory'
import { seedSdConfigItem } from '@/src/__tests__/factories/sd-config-item.factory'
import { seedWorkspaceIntegration } from '@/src/__tests__/factories/sd-integration.factory'
import { seedSdKbArticle } from '@/src/__tests__/factories/sd-kb.factory'
import { seedSdTicket } from '@/src/__tests__/factories/sd-ticket.factory'
import {
  seedSdTicketApproval,
  seedSdTicketTask,
} from '@/src/__tests__/factories/sd-ticket-tabs.factory'
import { seedSteelAgent } from '@/src/__tests__/factories/steel-agent.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWikiPage } from '@/src/__tests__/factories/wiki-page.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'

/*
 * Every tool of the AI over the real database: the reads and the previews in
 * the read-only scope (ADR 0097), the writes with their own login (ADR 0103). The workspace holds what used to make them write: no
 * ServiceDesk settings row, an overdue approval, an expired social token and
 * an Apollo key the provider rejects. A new read tool fails here until it has
 * arguments below.
 */
vi.mock('@/src/services/sd-integration-credentials', async (original) => ({
  ...(await original<object>()),
  decryptSdIntegrationToken: async () => ok('rejected-key'),
}))
vi.mock('@/src/lib/crypto', async (original) => ({
  ...(await original<object>()),
  decryptConnectionSecret: async () => 'secret',
}))
vi.mock('@/src/lib/social/crypto', async (original) => ({
  ...(await original<object>()),
  isTokenCryptoConfigured: () => true,
}))
vi.mock('@/src/lib/ai/knowledge/embeddings', async (original) => ({
  ...(await original<object>()),
  isEmbeddingProviderConfigured: () => true,
  embedTexts: async (texts: readonly string[]) =>
    ok({ vectors: texts.map(() => fakeEmbedding(1)), inputTokens: 5 }),
}))
vi.mock('@/src/lib/ai-actions/http-connector', async (original) => ({
  ...(await original<object>()),
  callConnector: async () =>
    ok({ ok: true, status: 200, body: { situacao: 'ok' } }),
}))

import type { AiToolContext } from '@/src/lib/ai/tools/types'
import { prisma } from '@/src/lib/prisma'
import { WorkspaceService } from '@/src/services/workspace.service'
import { WorkspaceModuleAccessService } from '@/src/services/workspace-module-access.service'

const DAY_MS = 24 * 60 * 60_000

/** The tools as a process started with (or without) the login of the AI. */
async function loadTools(login: 'app' | 'steel_ai_ro' | 'steel_ai_rw') {
  vi.resetModules()
  if (login !== 'app') {
    await prisma.$executeRawUnsafe(
      `ALTER ROLE ${login} LOGIN PASSWORD 'test-only'`,
    )
    const url = new URL(process.env.DATABASE_URL as string)
    url.username = login
    url.password = 'test-only'
    const name =
      login === 'steel_ai_ro' ? 'DATABASE_URL_AI_RO' : 'DATABASE_URL_AI_RW'
    vi.stubEnv(name, url.toString())
    vi.stubEnv('AI_RW_MODULES', 'CRM,SERVICE_DESK,COMMUNICATION,WORKSPACE')
  }
  const [
    { STEEL_AI_TOOLS },
    { AGENT_CHAT_TOOLS },
    { runReadTool, runTool },
    { previewTool },
    { logger },
    client,
  ] = await Promise.all([
    import('@/src/lib/ai/tools'),
    import('@/src/lib/ai/tools/agent-self'),
    import('@/src/lib/ai/tools/registry'),
    import('@/src/lib/ai/tools/preview'),
    import('@/lib/axiom/logger'),
    import('@/src/lib/prisma'),
  ])
  return {
    tools: [...STEEL_AI_TOOLS, ...AGENT_CHAT_TOOLS],
    runReadTool,
    runTool,
    previewTool,
    logger,
    client: client.prisma,
  }
}

async function seedEverything() {
  const owner = await seedUser({
    email: 'read-tools@stratustelecom.com.br',
    isPlatformAdmin: true,
  } as never)
  const { id: ws } = expectOk(
    await WorkspaceService.create(owner.id, { name: 'Read', slug: 'read' }),
  )
  await prisma.workspace.update({
    where: { id: ws },
    data: { wikiEnabled: true },
  })
  for (const module of ['SERVICE_DESK', 'CRM', 'COMMUNICATION'] as const) {
    expectOk(
      await WorkspaceModuleAccessService.setEnabled(owner.id, ws, module, true),
    )
  }
  const phase = await prisma.sdPhase.findFirstOrThrow({
    where: { workspaceId: ws, ticketType: 'INCIDENT' },
  })
  const ticket = await seedSdTicket(ws, phase.id, { assigneeId: owner.id })
  const approval = await seedSdTicketApproval(ws, ticket.id, owner.id, {
    expiresAt: new Date(Date.now() - DAY_MS),
  })
  const [configItem, article, lead, competitor, document, page, skill, thread] =
    await Promise.all([
      seedSdConfigItem(ws, owner.id),
      seedSdKbArticle(ws, { createdById: owner.id }),
      seedCrmLead(ws, owner.id, { ownerId: owner.id }),
      seedCrmCompetitor(ws, owner.id),
      seedDocument(ws, owner.id),
      seedWikiPage(ws, owner.id),
      seedAiSkill(ws),
      seedWhatsAppThread(ws, owner.id),
    ])
  const broadcast = await prisma.whatsAppBroadcastList.create({
    data: {
      workspaceId: ws,
      connectionId: thread.connectionId,
      createdById: owner.id,
      name: 'Aviso',
      messageBody: 'Olá',
    },
  })
  await prisma.crmSocialConnection.create({
    data: {
      workspaceId: ws,
      createdById: owner.id,
      platform: 'INSTAGRAM',
      externalAccountId: 'ig',
      accessToken: 'enc:token',
      isPrimary: true,
      tokenExpiresAt: new Date(Date.now() - DAY_MS),
    },
  })
  const apollo = await seedWorkspaceIntegration(ws, owner.id, {
    kind: 'APOLLO',
  })
  // Global catalog: not among the tables the setup truncates.
  await prisma.apolloKeyword.deleteMany({ where: { normalizedTerm: 'clinic' } })
  await prisma.apolloSegment.deleteMany({ where: { slug: 'clinicas' } })
  await prisma.apolloSegment.create({
    data: {
      slug: 'clinicas',
      name: 'Clínicas',
      active: true,
      keywords: {
        create: {
          term: 'clinic',
          normalizedTerm: 'clinic',
          origin: 'MANUAL',
          status: 'ACTIVE',
        },
      },
    },
  })
  await prisma.aiActionSettings.create({
    data: { workspaceId: ws, enabled: true },
  })
  const connector = await seedAiActionConnector({ workspaceId: ws })
  await prisma.sdSettings.deleteMany({ where: { workspaceId: ws } })

  const apolloArgs = { segment: 'Clínicas', cities: ['Curitiba, Brazil'] }
  const record = { recordType: 'lead', recordId: lead.id }
  const args: Record<string, Record<string, unknown>> = {
    ws_search: { query: 'Seed' },
    steel_search: { query: 'como trocar a senha' },
    sd_search_tickets: { query: 'Chamado' },
    sd_get_ticket: { ticket: ticket.id },
    sd_get_config_item: { configItem: configItem.id },
    sd_get_kb_article: { article: article.id },
    crm_get_record: record,
    crm_get_record_timeline: record,
    crm_get_competitor_growth: { competitorId: competitor.id },
    crm_apollo_preview_campaign: apolloArgs,
    crm_apollo_check_duplicates: apolloArgs,
    crm_apollo_estimate_cost: apolloArgs,
    document_get: { documentId: document.id },
    wiki_page_get: { pageId: page.id },
    zap_conversation_get: { conversationId: thread.id },
    zap_conversation_summary_context: { conversationId: thread.id },
    zap_contact_get: { contactId: thread.contactId },
    zap_broadcast_get: { broadcastId: broadcast.id },
    steel_get_skill: { slug: skill.slug },
    act_lookup: { connector: connector.key, params: { id: '1' } },
  }
  const ctx: AiToolContext = {
    workspaceId: ws,
    actorId: owner.id,
    source: 'assistant',
  }
  return {
    ctx,
    args,
    approval,
    apollo,
    owner,
    ticket,
    lead,
    thread,
    article,
    configItem,
    connector,
  }
}

/** Arguments that take every write tool to the end of its work. */
async function seedWriteArgs() {
  const seeded = await seedEverything()
  const { ctx, owner, ticket, lead, thread, article } = seeded
  const ws = ctx.workspaceId
  const pipeline = await seedCrmPipeline(ws, owner.id)
  const stage = await seedCrmPipelineStage(pipeline.id, {
    name: 'Proposta',
  })
  const [
    company,
    person,
    opportunity,
    task,
    note,
    list,
    reply,
    work,
    campaign,
    agent,
  ] = await Promise.all([
    seedCrmCompany(ws, owner.id),
    seedCrmPerson(ws, owner.id, { phones: ['5511988887777'] }),
    seedCrmOpportunity(ws, owner.id, pipeline.id, stage.id),
    seedCrmTask(ws, owner.id),
    seedCrmNote(ws, owner.id),
    seedCrmMailingList(ws, owner.id),
    prisma.whatsAppQuickReply.create({
      data: {
        workspaceId: ws,
        shortcut: 'ola',
        title: 'Olá',
        body: 'Olá',
      },
    }),
    seedSdTicketTask(ws, ticket.id, owner.id),
    seedCrmCampaign(ws, owner.id, {
      emailEnabled: false,
      whatsappEnabled: true,
      whatsappConnectionId: thread.connectionId,
      whatsappText: 'Olá',
      whatsappLegalBasis: 'CONSENT',
      audience: { mailingListIds: [], allPeople: true, leadStages: [] },
    }),
    seedSteelAgent({ workspaceId: ws, ownerId: owner.id }),
  ])
  const [proposed, lost, unowned, unassigned, closed, held, quiet, act] =
    await Promise.all([
      seedCrmLead(ws, owner.id, { stage: 'PROPOSAL_SENT' }),
      seedCrmLead(ws, owner.id, { stage: 'LOST', closeResult: 'LOST' }),
      seedCrmLead(ws, owner.id, { emails: ['ana@example.com'] }),
      seedSdTicket(ws, ticket.phaseId, { number: 2 }),
      seedWhatsAppThread(ws, owner.id, { status: 'CLOSED' }),
      seedWhatsAppThread(ws, owner.id, { assignedUserId: owner.id }),
      seedWhatsAppThread(ws, owner.id),
      seedAiActionConnector({ workspaceId: ws, kind: 'ACTION' }),
    ])
  const phase = await prisma.sdPhase.findFirstOrThrow({
    where: {
      workspaceId: ws,
      ticketType: 'INCIDENT',
      id: { not: ticket.phaseId },
    },
    orderBy: { position: 'asc' },
  })
  await prisma.whatsAppConnection.update({
    where: { id: thread.connectionId },
    data: { status: 'CONNECTED' },
  })
  await prisma.sdSettings.updateMany({
    where: { workspaceId: ws },
    data: { nextTicketNumber: 10 },
  })
  await prisma.crmLeadProposalPresentation.create({
    data: {
      leadId: proposed.id,
      createdById: owner.id,
      presentedAt: new Date(),
      format: 'ONLINE',
      amount: 10,
      interestLevel: 'HIGH',
    },
  })
  // Only Meta sends templates.
  await prisma.whatsAppConnection.update({
    where: { id: held.connectionId },
    data: {
      provider: 'META',
      status: 'CONNECTED',
      metaPhoneNumberId: 'phone',
      metaWabaId: 'waba',
      encryptedMetaAccessToken: 'enc:token',
    },
  })
  const template = await prisma.whatsAppTemplate.create({
    data: {
      workspaceId: ws,
      connectionId: held.connectionId,
      name: 'boas_vindas',
      language: 'pt_BR',
      category: 'UTILITY',
      status: 'APPROVED',
      components: [{ type: 'BODY', text: 'Olá' }],
    },
  })
  const inConversation = { conversationId: thread.id }
  const onTicket = { ticket: ticket.id }
  const name = { name: 'Novo' }
  const args: Record<string, Record<string, unknown>> = {
    sd_create_kb_draft_from_ticket: onTicket,
    sd_delete_kb_draft: { article: article.id },
    sd_create_ticket: {
      practice: 'incident',
      title: 'Impressora',
      requester: owner.name,
    },
    sd_update_ticket: { ...onTicket, title: 'Outro' },
    sd_assign_ticket: { ticket: unassigned.id, assignee: owner.name },
    sd_move_ticket_phase: { ...onTicket, phase: phase.name },
    sd_cancel_ticket: { ...onTicket, reason: 'Duplicado' },
    sd_add_internal_note: { ...onTicket, body: 'Nota' },
    sd_reply_to_requester: { ...onTicket, body: 'Oi' },
    sd_create_ticket_task: { ...onTicket, title: 'Ligar' },
    sd_complete_ticket_task: { ...onTicket, task: work.id },
    sd_delete_ticket_task: { ...onTicket, task: work.id },
    sd_request_approval: { ...onTicket, approvers: [owner.email] },
    sd_link_kb_article: { ...onTicket, article: article.id },
    sd_link_config_item: { ...onTicket, configItem: seeded.configItem.id },
    crm_create_lead: {
      ...name,
      emails: ['novo@example.com'],
      source: 'Cadastro manual',
    },
    crm_update_lead: { leadId: lead.id, name: 'Outro' },
    crm_delete_lead: { leadId: lead.id },
    crm_close_lead_won: {
      leadId: proposed.id,
      closedAmount: 10,
      billingType: 'MONTHLY',
      contractSignedAt: '2026-12-29',
    },
    crm_close_lead_lost: { leadId: lead.id, lossReason: 'PRICE' },
    crm_reopen_lead: { leadId: lost.id, reason: 'Voltou' },
    crm_create_mailing_list: name,
    crm_add_leads_to_list: { listId: list.id, leadIds: [unowned.id] },
    crm_create_opportunity: name,
    crm_update_opportunity: {
      opportunityId: opportunity.id,
      name: 'Outra',
    },
    crm_move_opportunity_stage: {
      opportunityId: opportunity.id,
      stage: 'Proposta',
    },
    crm_delete_opportunity: { opportunityId: opportunity.id },
    crm_create_person: name,
    crm_update_person: { personId: person.id, name: 'Outra' },
    crm_delete_person: { personId: person.id },
    crm_create_company: name,
    crm_update_company: { companyId: company.id, name: 'Outra' },
    crm_delete_company: { companyId: company.id },
    crm_create_task: { title: 'Ligar', companyId: company.id },
    crm_update_task: { taskId: task.id, title: 'Outra' },
    crm_delete_task: { taskId: task.id },
    crm_create_note: { title: 'Nota', companyId: company.id },
    crm_update_note: { noteId: note.id, title: 'Outra' },
    crm_delete_note: { noteId: note.id },
    crm_assign_owner: {
      recordType: 'lead',
      recordId: unowned.id,
      owner: owner.name,
    },
    crm_create_dashboard: { title: 'Painel' },
    crm_create_form: {
      ...name,
      action: 'LEAD',
      fields: [
        {
          key: 'nome',
          label: 'Nome',
          type: 'text',
          mapping: { target: 'lead', attribute: 'name' },
        },
      ],
    },
    crm_create_proposal: { title: 'Proposta', companyId: company.id },
    crm_apollo_propose_import: {
      segment: 'Clínicas',
      quantity: 5,
      listName: 'Lista',
    },
    crm_campaign_save_draft: {
      ...name,
      channel: 'EMAIL',
      mailingListIds: [list.id],
    },
    crm_campaign_propose_launch: {
      campaignId: campaign.id,
      startMode: 'NOW',
    },
    document_create: { title: 'Contrato', companyId: company.id },
    wiki_page_create: { title: 'Página' },
    zap_conversation_assign: { ...inConversation, userId: owner.id },
    zap_conversation_unassign: { conversationId: held.id },
    zap_conversation_close: inConversation,
    zap_conversation_reopen: { conversationId: closed.id },
    zap_conversation_set_ai: { conversationId: quiet.id, enabled: true },
    zap_contact_create: { waId: '5511988887777' },
    zap_contact_update: { contactId: thread.contactId, name: 'Outro' },
    zap_contact_delete: { contactId: thread.contactId },
    zap_quick_reply_create: { shortcut: 'oi', title: 'Oi', body: 'Olá' },
    zap_quick_reply_update: { quickReplyId: reply.id, title: 'Outra' },
    zap_quick_reply_delete: { quickReplyId: reply.id },
    zap_broadcast_create_draft: {
      ...name,
      connectionId: thread.connectionId,
      messageBody: 'Oi',
      contactIds: [thread.contactId],
    },
    zap_conversation_start: {
      contactId: thread.contactId,
      connectionId: thread.connectionId,
    },
    zap_message_send_text: { ...inConversation, text: 'Oi' },
    zap_media_send: {
      ...inConversation,
      type: 'IMAGE',
      mediaUrl: 'https://example.com/a.png',
    },
    zap_template_send: { conversationId: held.id, templateName: template.name },
    act_run: { connector: act.key, params: { id: '1' } },
    agent_save_skill: {
      ...name,
      slug: 'nova',
      description: 'Faz algo',
      instructions: 'Faça algo',
    },
    agent_set_routine: { cron: '0 9 * * 1' },
  }

  return { ctx, agent, args }
}

/** The action as the confirmation of a person leaves it, about to run. */
function confirmedAction(
  ctx: AiToolContext,
  tool: { name: string; kind: string },
  data: Partial<Prisma.AiPendingActionUncheckedCreateInput> = {},
) {
  return prisma.aiPendingAction.create({
    data: {
      workspaceId: ctx.workspaceId,
      requestedById: ctx.actorId,
      toolName: tool.name,
      kind: tool.kind as AiActionKind,
      args: {},
      preview: {},
      status: 'EXECUTED',
      expiresAt: new Date(Date.now() + DAY_MS),
      decidedById: ctx.actorId,
      decidedAt: new Date(),
      ...data,
    },
  })
}

describe('tools of the AI over the database', () => {
  it.each(['app', 'steel_ai_ro'] as const)(
    'should answer without writing anything, as %s',
    async (login) => {
      const { ctx, args, approval, apollo } = await seedEverything()
      const { tools, runReadTool, logger, client } = await loadTools(login)
      // Spied, not mocked: the setup file already loaded the client with it.
      const errors = vi.spyOn(logger, 'error')
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('{}', { status: 401 })),
      )
      const failed: Record<string, string> = {}
      for (const tool of tools.filter((t) => t.kind === 'READ')) {
        const run = await runReadTool(tool, ctx, args[tool.name] ?? {})
        if (!run.ok) failed[tool.name] = run.error.code
      }
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
      await client.$disconnect()

      const refused = errors.mock.calls.filter(
        ([event]) => event === 'db_scope.write_refused',
      )
      expect(refused).toEqual([])
      expect(failed).toEqual({
        crm_apollo_preview_campaign: 'CRM_APOLLO_INVALID_KEY',
        crm_apollo_check_duplicates: 'CRM_APOLLO_INVALID_KEY',
        crm_apollo_estimate_cost: 'CRM_APOLLO_INVALID_KEY',
      })

      const [after, integration, social, usage] = await Promise.all([
        prisma.sdTicketApproval.findUniqueOrThrow({
          where: { id: approval.id },
        }),
        prisma.workspaceIntegration.findUniqueOrThrow({
          where: { id: apollo.id },
        }),
        prisma.crmSocialConnection.findFirstOrThrow(),
        prisma.aiUsage.count(),
      ])
      expect(after.status).toBe('PENDING')
      // The bookkeeping of Steel still happens.
      expect(integration.status).toBe('ERROR')
      expect(social.status).toBe('EXPIRED')
      expect(usage).toBeGreaterThan(0)
    },
    120_000,
  )

  it.each(['app', 'steel_ai_ro'] as const)(
    'should preview every write without writing anything, as %s',
    async (login) => {
      const { ctx, agent, args } = await seedWriteArgs()
      const { tools, previewTool, logger, client } = await loadTools(login)
      const errors = vi.spyOn(logger, 'error')
      const failed: Record<string, string> = {}
      for (const tool of tools.filter((t) => t.kind !== 'READ')) {
        const own = tool.name.startsWith('agent_')
          ? { chatAgentId: agent.id }
          : {}
        const parsed = tool.parse(args[tool.name] ?? {})
        const run = parsed.ok
          ? await previewTool(tool, { ...ctx, ...own }, parsed.value)
          : parsed
        if (!run.ok) failed[tool.name] = `${run.error.code}`
      }
      vi.unstubAllEnvs()
      await client.$disconnect()

      expect(errors.mock.calls).toEqual([])
      expect(failed).toEqual({
        crm_apollo_propose_import: 'CRM_APOLLO_INVALID_KEY',
      })
    },
    120_000,
  )

  it.each(['app', 'steel_ai_rw'] as const)(
    'should write what every tool needs and nothing be denied, as %s',
    async (login) => {
      const { ctx, agent, args } = await seedWriteArgs()
      const { tools, runTool, logger, client } = await loadTools(login)
      const errors = vi.spyOn(logger, 'error')
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string | URL) =>
          Response.json(
            String(url).includes('apollo')
              ? { total_entries: 1, people: [{ id: 'p1', first_name: 'Ana' }] }
              : { messageId: createId(), messages: [{ id: createId() }] },
          ),
        ),
      )
      // What closes or deletes a record goes after what uses it.
      const last = (name: string, kind: string) =>
        [
          name === 'zap_conversation_close',
          name === 'sd_delete_ticket_task',
          name === 'sd_cancel_ticket',
          kind === 'DELETE',
        ].indexOf(true)
      const writes = tools
        .filter((t) => t.kind !== 'READ')
        .sort((a, b) => last(a.name, a.kind) - last(b.name, b.kind))
      const failed: Record<string, string> = {}
      for (const tool of writes) {
        const own = tool.name.startsWith('agent_')
          ? { chatAgentId: agent.id }
          : {}
        const run = await runTool(
          tool,
          { ...ctx, ...own },
          args[tool.name],
          (await confirmedAction(ctx, tool)).id,
        )
        if (!run.ok)
          failed[tool.name] = `${run.error.code}: ${run.error.message}`
      }
      // The reactions of Steel run on their own.
      await new Promise((resolve) => setTimeout(resolve, 1_000))
      vi.unstubAllGlobals()
      vi.unstubAllEnvs()
      await client.$disconnect()

      expect(errors.mock.calls).toEqual([])
      expect(failed).toEqual({})
    },
    120_000,
  )

  it('should refuse in the database what no person confirmed', async () => {
    const { ctx, args } = await seedWriteArgs()
    const { tools, runTool, client } = await loadTools('steel_ai_rw')
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string | URL) => {
        calls.push(String(url))
        return Response.json({
          total_entries: 1,
          people: [{ id: 'p1', first_name: 'Ana' }],
        })
      }),
    )
    const count = () =>
      Promise.all([
        prisma.crmApolloImport.count(),
        prisma.crmCampaign.count({ where: { status: { not: 'DRAFT' } } }),
        prisma.crmCampaignRecipient.count(),
        prisma.whatsAppMessage.count({ where: { direction: 'OUT' } }),
      ])
    const before = await count()
    const guarded = tools.filter((tool) =>
      [
        'crm_apollo_propose_import',
        'crm_campaign_propose_launch',
        'zap_message_send_text',
        'zap_media_send',
        'zap_template_send',
      ].includes(tool.name),
    )
    for (const tool of guarded) {
      const ids = [
        undefined,
        (await confirmedAction(ctx, tool, { autoExecuted: true })).id,
        (await confirmedAction(ctx, tool, { decidedById: null })).id,
        (await confirmedAction(ctx, tool, { status: 'PENDING' })).id,
        (await confirmedAction(ctx, tool, { executedAt: new Date() })).id,
      ]
      for (const id of ids) {
        const run = await runTool(tool, ctx, args[tool.name], id)
        expect(run.ok, `${tool.name} with ${id}`).toBe(false)
      }
    }
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    await client.$disconnect()
    expect(guarded).toHaveLength(5)
    // No message left for the provider either; Meta only told the rating.
    expect(calls.filter((url) => !/apollo|quality_rating/.test(url))).toEqual([])
    expect(await count()).toEqual(before)
  }, 120_000)
})
