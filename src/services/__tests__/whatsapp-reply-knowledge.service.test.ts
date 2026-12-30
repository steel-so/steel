import type { ModuleKind } from '@prisma/client'
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest'
import {
  createFakeKnowledgeHit,
  createFakeKnowledgePassageDTO,
} from '@/src/__tests__/factories/ai-knowledge.factory'
import { createFakeWorkspaceAiSettings } from '@/src/__tests__/factories/ai-settings.factory'
import { createFakeWorkspaceModuleAccess } from '@/src/__tests__/factories/workspace-module-access.factory'
import { databaseError } from '@/src/errors'
import type { KnowledgeChunkHit } from '@/src/lib/ai/knowledge/types'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/ai-settings.repository')
vi.mock('@/src/repositories/wiki-page.repository')
vi.mock('@/src/repositories/wiki-settings.repository')
vi.mock('@/src/repositories/workspace-module-access.repository')
vi.mock('@/src/services/ai-knowledge-search.service')
vi.mock('@/lib/axiom/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}))

import { logger } from '@/lib/axiom/logger'
import { REPLY_KNOWLEDGE_CHAR_BUDGET } from '@/src/lib/whatsapp/reply-knowledge'
import { WorkspaceAiSettingsRepository } from '@/src/repositories/ai-settings.repository'
import { WikiPageRepository } from '@/src/repositories/wiki-page.repository'
import { WikiSettingsRepository } from '@/src/repositories/wiki-settings.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { AiKnowledgeSearchService } from '../ai-knowledge-search.service'
import { WhatsAppReplyKnowledgeService } from '../whatsapp-reply-knowledge.service'

const aiSettings = vi.mocked(WorkspaceAiSettingsRepository)
const wikiPages = vi.mocked(WikiPageRepository)
const wikiSettings = vi.mocked(WikiSettingsRepository)
const modules = vi.mocked(WorkspaceModuleAccessRepository)
const search = vi.mocked(AiKnowledgeSearchService)

const WS = 'ws1'

function found(...hits: KnowledgeChunkHit[]) {
  return ok({
    mode: 'hybrid' as const,
    fallback: null,
    fused: hits.map((chunk) => ({ chunk, score: 1, ranks: { vector: 1 } })),
  })
}

function enable(...kinds: ModuleKind[]) {
  modules.listByWorkspace.mockResolvedValue(
    ok(
      kinds.map((module) =>
        createFakeWorkspaceModuleAccess({ workspaceId: WS, module }),
      ),
    ),
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  aiSettings.findByWorkspace.mockResolvedValue(ok(null))
  enable('SERVICE_DESK')
  wikiSettings.isEnabled.mockResolvedValue(ok(true))
  search.retrieve.mockResolvedValue(found())
  wikiPages.listPublishedIds.mockResolvedValue(ok(new Set()))
})

describe('WhatsAppReplyKnowledgeService.forCustomerReply', () => {
  it('should skip very short queries without touching the index', async () => {
    expect(
      await WhatsAppReplyKnowledgeService.forCustomerReply(WS, ' a '),
    ).toEqual([])
    expect(search.retrieve).not.toHaveBeenCalled()
  })

  it('should return nothing when Steel AI is off', async () => {
    aiSettings.findByWorkspace.mockResolvedValue(
      ok(createFakeWorkspaceAiSettings({ aiEnabled: false })),
    )
    expect(
      await WhatsAppReplyKnowledgeService.forCustomerReply(WS, 'horário'),
    ).toEqual([])
    expect(search.retrieve).not.toHaveBeenCalled()
  })

  it('should search public chunks only, as no user and not as an agent', async () => {
    search.retrieve.mockResolvedValue(
      found(
        createFakeKnowledgeHit({
          sourceType: 'sd-kb-article',
          sourceId: 'kb1',
          title: 'Horário de atendimento',
          content: 'Atendemos de segunda a sexta.',
        }),
      ),
    )

    const entries = await WhatsAppReplyKnowledgeService.forCustomerReply(
      WS,
      'qual o horário',
    )

    expect(search.retrieve).toHaveBeenCalledWith(
      {
        workspaceId: WS,
        userId: '',
        types: ['sd-kb-article', 'wiki-page'],
        isSdAgent: false,
        limit: 20,
      },
      'qual o horário',
      null,
    )
    expect(entries).toEqual([
      {
        sourceLabel: 'Artigo da base de conhecimento',
        title: 'Horário de atendimento',
        text: 'Atendemos de segunda a sexta.',
      },
    ])
  })

  it('should keep only published Wiki pages', async () => {
    search.retrieve.mockResolvedValue(
      found(
        createFakeKnowledgeHit({ sourceId: 'internal', title: 'Interna' }),
        createFakeKnowledgeHit({ sourceId: 'public', title: 'Pública' }),
      ),
    )
    wikiPages.listPublishedIds.mockResolvedValue(ok(new Set(['public'])))

    const entries = await WhatsAppReplyKnowledgeService.forCustomerReply(
      WS,
      'política de troca',
    )

    expect(wikiPages.listPublishedIds).toHaveBeenCalledWith(WS, [
      'internal',
      'public',
    ])
    expect(entries.map((e) => e.title)).toEqual(['Pública'])
  })

  it('should drop KB when ServiceDesk is off and Wiki when it is off', async () => {
    enable('CRM')
    wikiSettings.isEnabled.mockResolvedValue(ok(false))

    expect(
      await WhatsAppReplyKnowledgeService.forCustomerReply(WS, 'horário'),
    ).toEqual([])
    expect(search.retrieve).not.toHaveBeenCalled()
  })

  it('should search only the Wiki when ServiceDesk is off', async () => {
    enable('CRM')
    await WhatsAppReplyKnowledgeService.forCustomerReply(WS, 'horário')
    expect(search.retrieve).toHaveBeenCalledWith(
      expect.objectContaining({ types: ['wiki-page'] }),
      'horário',
      null,
    )
  })

  it('should return nothing when there are no hits', async () => {
    expect(
      await WhatsAppReplyKnowledgeService.forCustomerReply(WS, 'horário'),
    ).toEqual([])
    expect(wikiPages.listPublishedIds).not.toHaveBeenCalled()
  })

  it.each([
    ['settings', () => aiSettings.findByWorkspace as unknown as Mock],
    ['modules', () => modules.listByWorkspace as unknown as Mock],
    ['wiki', () => wikiSettings.isEnabled as unknown as Mock],
    ['search', () => search.retrieve as unknown as Mock],
    ['published', () => wikiPages.listPublishedIds as unknown as Mock],
  ])('should degrade to no entries when %s fails', async (_name, mock) => {
    search.retrieve.mockResolvedValue(found(createFakeKnowledgeHit()))
    mock().mockResolvedValue(err(databaseError('x')))

    expect(
      await WhatsAppReplyKnowledgeService.forCustomerReply(WS, 'horário'),
    ).toEqual([])
  })

  it('should log and return nothing when something throws', async () => {
    search.retrieve.mockRejectedValue(new Error('boom'))
    expect(
      await WhatsAppReplyKnowledgeService.forCustomerReply(WS, 'horário'),
    ).toEqual([])
    expect(logger.warn).toHaveBeenCalledWith(
      'whatsapp.reply_knowledge.failed',
      expect.objectContaining({ audience: 'customer', reason: 'boom' }),
    )
  })

  it('should log non-Error failures too', async () => {
    search.retrieve.mockRejectedValue('boom')
    await WhatsAppReplyKnowledgeService.forCustomerReply(WS, 'horário')
    expect(logger.warn).toHaveBeenCalledWith(
      'whatsapp.reply_knowledge.failed',
      expect.objectContaining({ reason: 'boom' }),
    )
  })
})

describe('WhatsAppReplyKnowledgeService.fromDocuments', () => {
  it('should bring the part of a document that matches, public chunks only', async () => {
    search.retrieve.mockResolvedValue(
      found(
        createFakeKnowledgeHit({
          sourceType: 'zap-knowledge-doc',
          sourceId: 'doc1',
          chunkIndex: 30,
          title: 'contrato.pdf',
          content: 'A multa é de 20%.',
        }),
      ),
    )
    expect(
      await WhatsAppReplyKnowledgeService.fromDocuments(WS, 'qual a multa'),
    ).toEqual([
      {
        sourceLabel: 'Documento da IA do WhatsApp',
        title: 'contrato.pdf',
        text: 'A multa é de 20%.',
      },
    ])
    expect(search.retrieve).toHaveBeenCalledWith(
      expect.objectContaining({
        types: ['zap-knowledge-doc'],
        userId: '',
        isSdAgent: false,
      }),
      'qual a multa',
      null,
    )
  })

  it('should return nothing for a short query or a failed search', async () => {
    expect(await WhatsAppReplyKnowledgeService.fromDocuments(WS, 'a')).toEqual(
      [],
    )
    expect(search.retrieve).not.toHaveBeenCalled()
    search.retrieve.mockResolvedValueOnce(err(databaseError('x')))
    expect(
      await WhatsAppReplyKnowledgeService.fromDocuments(WS, 'multa'),
    ).toEqual([])
    search.retrieve.mockRejectedValueOnce(new Error('boom'))
    expect(
      await WhatsAppReplyKnowledgeService.fromDocuments(WS, 'multa'),
    ).toEqual([])
  })
})

describe('WhatsAppReplyKnowledgeService.forAgent', () => {
  it('should skip very short queries', async () => {
    expect(await WhatsAppReplyKnowledgeService.forAgent('u1', WS, '')).toEqual(
      [],
    )
    expect(search.findPassages).not.toHaveBeenCalled()
  })

  it('should search KB and Wiki as the agent and map the snippets', async () => {
    search.findPassages.mockResolvedValue(
      ok({
        mode: 'text',
        passages: [
          createFakeKnowledgePassageDTO({
            title: 'Reagendamento',
            text: 'Reagende com 24h.',
          }),
        ],
      }),
    )

    const entries = await WhatsAppReplyKnowledgeService.forAgent(
      'u1',
      WS,
      'reagendar',
    )

    expect(search.findPassages).toHaveBeenCalledWith(
      'u1',
      WS,
      { q: 'reagendar', sources: ['sd-kb-article', 'wiki-page'], limit: 3 },
      REPLY_KNOWLEDGE_CHAR_BUDGET,
    )
    expect(entries).toEqual([
      {
        sourceLabel: 'Página da Wiki',
        title: 'Reagendamento',
        text: 'Reagende com 24h.',
      },
    ])
  })

  it('should return nothing when the search is refused', async () => {
    search.findPassages.mockResolvedValue(err(databaseError('x')))
    expect(
      await WhatsAppReplyKnowledgeService.forAgent('u1', WS, 'reagendar'),
    ).toEqual([])
  })

  it('should log and return nothing when the search throws', async () => {
    search.findPassages.mockRejectedValue(new Error('boom'))
    expect(
      await WhatsAppReplyKnowledgeService.forAgent('u1', WS, 'reagendar'),
    ).toEqual([])
    expect(logger.warn).toHaveBeenCalledWith(
      'whatsapp.reply_knowledge.failed',
      expect.objectContaining({ audience: 'agent' }),
    )
  })

  it('should log non-Error failures too', async () => {
    search.findPassages.mockRejectedValue('boom')
    await WhatsAppReplyKnowledgeService.forAgent('u1', WS, 'reagendar')
    expect(logger.warn).toHaveBeenCalledWith(
      'whatsapp.reply_knowledge.failed',
      expect.objectContaining({ reason: 'boom' }),
    )
  })
})
