import type { ModuleKind } from '@prisma/client'
import { logger } from '@/lib/axiom/logger'
import {
  type SourcePassage,
  selectPassages,
} from '@/src/lib/ai/knowledge/passages'
import {
  KNOWLEDGE_SOURCES,
  type KnowledgeSourceType,
} from '@/src/lib/ai/knowledge/sources'
import type { KnowledgeChunkHit } from '@/src/lib/ai/knowledge/types'
import {
  REPLY_KNOWLEDGE_CHAR_BUDGET,
  REPLY_KNOWLEDGE_CHUNKS_PER_SOURCE,
  REPLY_KNOWLEDGE_MAX_SOURCES,
  type ReplyKnowledgeEntry,
} from '@/src/lib/whatsapp/reply-knowledge'
import { toEffectiveAiSettings } from '@/src/mappers/ai-settings.mapper'
import { WorkspaceAiSettingsRepository } from '@/src/repositories/ai-settings.repository'
import { WikiPageRepository } from '@/src/repositories/wiki-page.repository'
import { WikiSettingsRepository } from '@/src/repositories/wiki-settings.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { AiKnowledgeSearchService } from './ai-knowledge-search.service'

/**
 * Retrieval of KB articles and Wiki pages for the WhatsApp AI, through the
 * unified knowledge index (ADR 0037). Every path is best effort: any
 * failure logs and returns no entries, so a reply is never blocked by the
 * knowledge lookup.
 *
 * - `forCustomerReply` (auto-reply, no logged-in user): the answer goes to
 *   an end customer, so only what is meant for people outside the team is
 *   eligible — KB articles visible in the portal (chunk audience PUBLIC)
 *   and Wiki pages with a public link. Internal articles and unpublished
 *   Wiki pages never reach the prompt.
 * - `fromDocuments` (auto-reply): the parts of the documents uploaded for
 *   the WhatsApp AI that match the question, for a workspace whose documents
 *   are too long to go whole into the prompt.
 * - `forAgent` (copilot): the human agent reviews the draft before sending,
 *   so the search runs as that agent and follows their permissions
 *   (`AiKnowledgeSearchService`).
 */

const CANDIDATES = 20
const SOURCES: KnowledgeSourceType[] = ['sd-kb-article', 'wiki-page']
/** No user: PUBLIC chunks only (never PARTIES/AGENTS). */
const PUBLIC_ONLY = { userId: '', isSdAgent: false, limit: CANDIDATES }
/** Text taken from the workspace's own documents when they do not all fit. */
const DOCUMENT_LIMITS = { sources: 8, chunksPerSource: 6, chars: 12_000 }

function toEntries(
  passages: SourcePassage<KnowledgeChunkHit>[],
): ReplyKnowledgeEntry[] {
  return passages
    .filter(({ text }) => text)
    .map(({ best, text }) => ({
      sourceLabel: KNOWLEDGE_SOURCES[best.sourceType].label,
      title: best.title,
      text,
    }))
}

export const WhatsAppReplyKnowledgeService = {
  async forCustomerReply(
    workspaceId: string,
    query: string,
  ): Promise<ReplyKnowledgeEntry[]> {
    const q = query.trim()
    if (q.length < 2) return []
    try {
      const settings =
        await WorkspaceAiSettingsRepository.findByWorkspace(workspaceId)
      if (!settings.ok || !toEffectiveAiSettings(settings.value).aiEnabled) {
        return []
      }
      const [modules, wiki] = await Promise.all([
        WorkspaceModuleAccessRepository.listByWorkspace(workspaceId),
        WikiSettingsRepository.isEnabled(workspaceId),
      ])
      if (!modules.ok || !wiki.ok) return []
      const enabled = new Set<ModuleKind>(
        modules.value.filter((m) => m.enabled).map((m) => m.module),
      )
      const types = SOURCES.filter((type) => {
        const meta = KNOWLEDGE_SOURCES[type]
        if (meta.module && !enabled.has(meta.module)) return false
        return meta.gate !== 'wiki' || wiki.value
      })
      if (types.length === 0) return []

      const found = await AiKnowledgeSearchService.retrieve(
        { ...PUBLIC_ONLY, workspaceId, types },
        q,
        null,
      )
      if (!found.ok || found.value.fused.length === 0) return []
      const { fused } = found.value

      const wikiIds = [
        ...new Set(
          fused
            .filter((f) => f.chunk.sourceType === 'wiki-page')
            .map((f) => f.chunk.sourceId),
        ),
      ]
      const published = await WikiPageRepository.listPublishedIds(
        workspaceId,
        wikiIds,
      )
      if (!published.ok) return []

      const allowed = fused.filter(
        ({ chunk }) =>
          chunk.sourceType !== 'wiki-page' ||
          published.value.has(chunk.sourceId),
      )
      return toEntries(
        selectPassages(allowed, {
          sources: REPLY_KNOWLEDGE_MAX_SOURCES,
          chunksPerSource: REPLY_KNOWLEDGE_CHUNKS_PER_SOURCE,
          chars: REPLY_KNOWLEDGE_CHAR_BUDGET,
        }),
      )
    } catch (error) {
      logger.warn('whatsapp.reply_knowledge.failed', {
        component: 'WhatsAppReplyKnowledgeService',
        audience: 'customer',
        workspaceId,
        reason: error instanceof Error ? error.message : String(error),
      })
      return []
    }
  },

  async fromDocuments(
    workspaceId: string,
    query: string,
  ): Promise<ReplyKnowledgeEntry[]> {
    const q = query.trim()
    if (q.length < 2) return []
    try {
      const found = await AiKnowledgeSearchService.retrieve(
        { ...PUBLIC_ONLY, workspaceId, types: ['zap-knowledge-doc'] },
        q,
        null,
      )
      if (!found.ok) return []
      return toEntries(selectPassages(found.value.fused, DOCUMENT_LIMITS))
    } catch (error) {
      logger.warn('whatsapp.reply_knowledge.failed', {
        component: 'WhatsAppReplyKnowledgeService',
        audience: 'customer',
        workspaceId,
        reason: error instanceof Error ? error.message : String(error),
      })
      return []
    }
  },

  async forAgent(
    actorId: string,
    workspaceId: string,
    query: string,
  ): Promise<ReplyKnowledgeEntry[]> {
    const q = query.trim()
    if (q.length < 2) return []
    try {
      const found = await AiKnowledgeSearchService.findPassages(
        actorId,
        workspaceId,
        {
          q,
          sources: SOURCES,
          limit: REPLY_KNOWLEDGE_MAX_SOURCES,
        },
        REPLY_KNOWLEDGE_CHAR_BUDGET,
      )
      if (!found.ok) return []
      return found.value.passages.map((r) => ({
        sourceLabel: r.sourceLabel,
        title: r.title,
        text: r.text,
      }))
    } catch (error) {
      logger.warn('whatsapp.reply_knowledge.failed', {
        component: 'WhatsAppReplyKnowledgeService',
        audience: 'agent',
        workspaceId,
        reason: error instanceof Error ? error.message : String(error),
      })
      return []
    }
  },
}
