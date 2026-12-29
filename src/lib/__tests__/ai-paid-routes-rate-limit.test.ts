import type { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

vi.mock('@/lib/axiom/server', () => ({
  withAxiom: (handler: unknown) => handler,
}))
vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))
vi.mock('@/src/lib/auth-session', () => ({ getAuthSession: vi.fn() }))
vi.mock('@/src/lib/consent', () => ({ requireConsent: vi.fn() }))
vi.mock('@/src/lib/rate-limit', () => ({
  aiMessageLimiter: { name: 'ai_message' },
  apiLimiter: { name: 'api' },
  emailLimiter: { name: 'email' },
  consume: vi.fn(),
}))
vi.mock('@/src/lib/ai/sse', () => ({ steelAiSseResponse: vi.fn() }))
vi.mock('@/src/services/ai-conversation.service', () => ({
  AiConversationService: { listMessages: vi.fn() },
}))
vi.mock('@/src/services/steel-ai-chat.service', () => ({
  SteelAiChatService: { sendMessage: vi.fn() },
}))
vi.mock('@/src/services/crm-text-ai.service', () => ({
  CrmTextAiService: { assist: vi.fn() },
}))
vi.mock('@/src/services/crm-email-ai.service', () => ({
  CrmEmailAiService: {
    rewrite: vi.fn(),
    generateSection: vi.fn(),
    suggestCampaignCopy: vi.fn(),
  },
}))
vi.mock('@/src/services/crm-banner.service', () => ({
  CrmBannerService: { generateCopy: vi.fn() },
}))
vi.mock('@/src/services/crm-newsletter-ai.service', () => ({
  CrmNewsletterAiService: { draft: vi.fn(), subjects: vi.fn() },
}))
vi.mock('@/src/services/wiki-ai.service', () => ({
  WikiAiService: { rewrite: vi.fn() },
}))
vi.mock('@/src/services/document-import.service', () => ({
  DocumentImportService: { create: vi.fn() },
}))
vi.mock('@/src/services/crm-email-builder.service', () => ({
  CrmEmailBuilderService: { testSend: vi.fn() },
}))

import { POST as chatMessage } from '@/app/api/workspaces/[id]/ai/conversations/[conversationId]/messages/route'
import { POST as textAi } from '@/app/api/workspaces/[id]/crm/ai/text/route'
import { POST as bannerAi } from '@/app/api/workspaces/[id]/crm/banners/ai/route'
import { POST as documentImport } from '@/app/api/workspaces/[id]/crm/documents/imports/route'
import { POST as campaignCopy } from '@/app/api/workspaces/[id]/crm/email-ai/campaign-copy/route'
import { POST as emailRewrite } from '@/app/api/workspaces/[id]/crm/email-ai/rewrite/route'
import { POST as emailSection } from '@/app/api/workspaces/[id]/crm/email-ai/section/route'
import { POST as testSend } from '@/app/api/workspaces/[id]/crm/email-templates/[templateId]/test-send/route'
import { POST as newsletterDraft } from '@/app/api/workspaces/[id]/crm/newsletters/[newsletterId]/issues/[issueId]/ai/draft/route'
import { POST as newsletterSubjects } from '@/app/api/workspaces/[id]/crm/newsletters/[newsletterId]/issues/[issueId]/ai/subjects/route'
import { siteAiRoute } from '@/app/api/workspaces/[id]/crm/sites/_lib/ai-handler'
import { POST as wikiAi } from '@/app/api/workspaces/[id]/wiki/[wikiPageId]/ai/route'
import { rateLimited } from '@/src/errors/app-error'
import { getAuthSession } from '@/src/lib/auth-session'
import { consume } from '@/src/lib/rate-limit'
import { err, ok } from '@/src/lib/result'
import { CrmBannerService } from '@/src/services/crm-banner.service'
import { CrmEmailAiService } from '@/src/services/crm-email-ai.service'
import { CrmEmailBuilderService } from '@/src/services/crm-email-builder.service'
import { CrmNewsletterAiService } from '@/src/services/crm-newsletter-ai.service'
import { CrmTextAiService } from '@/src/services/crm-text-ai.service'
import { DocumentImportService } from '@/src/services/document-import.service'
import { SteelAiChatService } from '@/src/services/steel-ai-chat.service'
import { WikiAiService } from '@/src/services/wiki-ai.service'

type Handler = (req: NextRequest, ctx: unknown) => Promise<Response>

const siteRun = vi.fn()
const siteAi = siteAiRoute(
  { consent: '/sites/ai', body: z.object({}) },
  siteRun,
)

function post(handler: unknown) {
  const request = new Request('http://localhost/api/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  })
  const params = Promise.resolve({
    id: 'ws1',
    conversationId: 'c1',
    templateId: 't1',
    newsletterId: 'n1',
    issueId: 'i1',
    wikiPageId: 'p1',
  })
  return (handler as Handler)(request as NextRequest, { params })
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getAuthSession).mockResolvedValue(
    ok({ user: { id: 'u1' } } as never),
  )
  vi.mocked(consume).mockResolvedValue(err(rateLimited(30)))
})

describe('paid routes over the rate limit', () => {
  it.each([
    ['Steel AI chat', chatMessage, SteelAiChatService.sendMessage],
    ['CRM text AI', textAi, CrmTextAiService.assist],
    ['e-mail AI rewrite', emailRewrite, CrmEmailAiService.rewrite],
    ['e-mail AI section', emailSection, CrmEmailAiService.generateSection],
    ['campaign copy AI', campaignCopy, CrmEmailAiService.suggestCampaignCopy],
    ['banner AI', bannerAi, CrmBannerService.generateCopy],
    ['newsletter AI draft', newsletterDraft, CrmNewsletterAiService.draft],
    [
      'newsletter AI subjects',
      newsletterSubjects,
      CrmNewsletterAiService.subjects,
    ],
    ['wiki AI', wikiAi, WikiAiService.rewrite],
    ['document AI import', documentImport, DocumentImportService.create],
    ['site builder AI', siteAi, siteRun],
  ])(
    '%s: answers 429 per user without spending AI',
    async (_name, handler, work) => {
      const response = await post(handler)

      expect(response.status).toBe(429)
      expect(response.headers.get('Retry-After')).toBe('30')
      expect(consume).toHaveBeenCalledWith({ name: 'ai_message' }, 'user:u1')
      expect(work).not.toHaveBeenCalled()
    },
  )

  it('e-mail test send: answers 429 per user without sending', async () => {
    const response = await post(testSend)

    expect(response.status).toBe(429)
    expect(consume).toHaveBeenCalledWith({ name: 'email' }, 'user:u1')
    expect(CrmEmailBuilderService.testSend).not.toHaveBeenCalled()
  })
})
