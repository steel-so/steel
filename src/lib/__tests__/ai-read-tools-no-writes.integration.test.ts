import { describe, expect, it, vi } from 'vitest'
import { fakeEmbedding } from '@/src/__tests__/factories/ai-knowledge.factory'
import { seedWhatsAppThread } from '@/src/__tests__/factories/ai-quality.factory'
import { seedAiSkill } from '@/src/__tests__/factories/ai-skill-memory.factory'
import { seedCrmCompetitor } from '@/src/__tests__/factories/crm-competitor.factory'
import { seedCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { seedDocument } from '@/src/__tests__/factories/document-backend.factory'
import { seedAiActionConnector } from '@/src/__tests__/factories/nov-ai-actions.factory'
import { seedSdConfigItem } from '@/src/__tests__/factories/sd-config-item.factory'
import { seedWorkspaceIntegration } from '@/src/__tests__/factories/sd-integration.factory'
import { seedSdKbArticle } from '@/src/__tests__/factories/sd-kb.factory'
import { seedSdTicket } from '@/src/__tests__/factories/sd-ticket.factory'
import { seedSdTicketApproval } from '@/src/__tests__/factories/sd-ticket-tabs.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWikiPage } from '@/src/__tests__/factories/wiki-page.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'

/*
 * Every read tool of the AI, over the real database, inside the read-only
 * scope (ADR 0097). The workspace holds what used to make them write: no
 * ServiceDesk settings row, an overdue approval, an expired social token and
 * an Apollo key the provider rejects. A new read tool fails here until it has
 * arguments below.
 */
vi.mock('@/src/services/sd-integration-credentials', async (original) => ({
  ...(await original<object>()),
  decryptSdIntegrationToken: async () => ok('rejected-key'),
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
async function loadTools(login: 'app' | 'steel_ai_ro') {
  vi.resetModules()
  if (login === 'steel_ai_ro') {
    await prisma.$executeRawUnsafe(
      "ALTER ROLE steel_ai_ro LOGIN PASSWORD 'test-only'",
    )
    const url = new URL(process.env.DATABASE_URL as string)
    url.username = login
    url.password = 'test-only'
    vi.stubEnv('DATABASE_URL_AI_RO', url.toString())
  }
  const [{ STEEL_AI_TOOLS }, { runReadTool }, { logger }, client] =
    await Promise.all([
      import('@/src/lib/ai/tools'),
      import('@/src/lib/ai/tools/registry'),
      import('@/lib/axiom/logger'),
      import('@/src/lib/prisma'),
    ])
  return { STEEL_AI_TOOLS, runReadTool, logger, client: client.prisma }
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
  return { ctx, args, approval, apollo }
}

describe('read tools of the AI', () => {
  it.each(['app', 'steel_ai_ro'] as const)(
    'should answer without writing anything, as %s',
    async (login) => {
      const { ctx, args, approval, apollo } = await seedEverything()
      const { STEEL_AI_TOOLS, runReadTool, logger, client } =
        await loadTools(login)
      // Spied, not mocked: the setup file already loaded the client with it.
      const errors = vi.spyOn(logger, 'error')
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => new Response('{}', { status: 401 })),
      )
      const failed: Record<string, string> = {}
      for (const tool of STEEL_AI_TOOLS.filter((t) => t.kind === 'READ')) {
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
    60_000,
  )
})
