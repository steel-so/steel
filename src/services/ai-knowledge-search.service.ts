import type { ModuleKind } from '@prisma/client'
import { logger } from '@/lib/axiom/logger'
import { aiDisabled } from '@/src/errors/app-error'
import { KNOWLEDGE_EMBEDDING_MODEL } from '@/src/lib/ai/knowledge/embeddings'
import {
  bestChunkPerSource,
  type FusedChunk,
  fuseRankings,
  snippetAround,
} from '@/src/lib/ai/knowledge/fusion'
import { selectPassages } from '@/src/lib/ai/knowledge/passages'
import {
  KNOWLEDGE_SOURCE_TYPES,
  KNOWLEDGE_SOURCES,
  type KnowledgeSourceType,
} from '@/src/lib/ai/knowledge/sources'
import type {
  KnowledgeChunkHit,
  KnowledgeChunkQuery,
} from '@/src/lib/ai/knowledge/types'
import { can } from '@/src/lib/permissions'
import { err, ok, type Result } from '@/src/lib/result'
import {
  toAiKnowledgePassageDTO,
  toAiKnowledgeResultDTO,
} from '@/src/mappers/ai-knowledge.mapper'
import { toEffectiveAiSettings } from '@/src/mappers/ai-settings.mapper'
import { AiKnowledgeChunkRepository } from '@/src/repositories/ai-knowledge-chunk.repository'
import { WorkspaceAiSettingsRepository } from '@/src/repositories/ai-settings.repository'
import { SearchSourceRepository } from '@/src/repositories/search-source.repository'
import { WikiSettingsRepository } from '@/src/repositories/wiki-settings.repository'
import { WorkspaceRepository } from '@/src/repositories/workspace.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import {
  AI_KNOWLEDGE_DEFAULT_LIMIT,
  type AiKnowledgeSearchInput,
} from '@/src/schemas/ai-knowledge.schema'
import type {
  AiKnowledgePassagesDTO,
  AiKnowledgeSearchResponseDTO,
} from '@/types/ai-knowledge'
import { AiKnowledgeEmbeddingService } from './ai-knowledge-embedding.service'
import { assertMember } from './authz'
import { SdAccess } from './sd-access'

/**
 * Steel AI knowledge search (ADR 0037): hybrid retrieval over the chunks
 * of KB articles, Wiki pages, resolved tickets, WhatsApp AI documents, CRM
 * notes and proposals. Authorization is decided here, per source type,
 * before any query runs, with the rule of each source's own service:
 * membership → Steel AI on → module enabled → the source gate (Wiki on,
 * OWNER/ADMIN for the WhatsApp AI documents, ServiceDesk agent or
 * requester) → RBAC `VIEW`. The repository then filters by that
 * allow-list and by `audience` inside the SQL, and requester tickets are
 * re-checked against the live rows.
 */

/** Candidates fetched from each retrieval before the fusion. */
export const KNOWLEDGE_CANDIDATES = 40
/**
 * Below this cosine similarity a vector-only match is noise (unrelated pt-BR
 * texts sit around 0.1–0.2). It does not tell whether the base has the answer:
 * questions it cannot answer still reach 0.4–0.6 on the nearest subject.
 */
export const KNOWLEDGE_MIN_SIMILARITY = 0.25

/**
 * What one search hands to a model. The tool result is cut at 20 KB of JSON
 * (`TOOL_OUTPUT_MAX_BYTES`), so the text, the links and the excerpts of up to
 * `AI_KNOWLEDGE_MAX_LIMIT` sources have to fit in it.
 */
export const PASSAGE_CHARS = 8_000
export const PASSAGE_CHUNKS_PER_SOURCE = 3
/** Excerpt of a source that came back after the text budget was spent. */
const PASSAGE_EXCERPT_CHARS = 160

export interface KnowledgeRetrieval {
  mode: 'hybrid' | 'text'
  /** Why the semantic half did not run; `null` when it did. */
  fallback: string | null
  fused: FusedChunk<KnowledgeChunkHit>[]
}

interface PermittedSearch extends KnowledgeRetrieval {
  slug: string
  words: string[]
}

export interface KnowledgeAccess {
  types: KnowledgeSourceType[]
  isSdAgent: boolean
  slug: string
}

/** Words of the query, for the snippet window (no SQL involved). */
function queryWords(q: string): string[] {
  return q
    .split(/[^\p{L}\p{N}]+/u)
    .map((w) => w.trim())
    .filter((w) => w.length >= 3)
}

export const AiKnowledgeSearchService = {
  /** Which source types `actorId` may search in this workspace. */
  async resolveAccess(
    actorId: string,
    workspaceId: string,
  ): Promise<Result<KnowledgeAccess>> {
    const membership = await assertMember(actorId, workspaceId)
    if (!membership.ok) return membership

    const settings =
      await WorkspaceAiSettingsRepository.findByWorkspace(workspaceId)
    if (!settings.ok) return settings
    if (!toEffectiveAiSettings(settings.value).aiEnabled) {
      return err(aiDisabled())
    }

    const [workspace, modules, wiki] = await Promise.all([
      WorkspaceRepository.findById(workspaceId),
      WorkspaceModuleAccessRepository.listByWorkspace(workspaceId),
      WikiSettingsRepository.isEnabled(workspaceId),
    ])
    if (!workspace.ok) return workspace
    if (!modules.ok) return modules
    if (!wiki.ok) return wiki
    const enabled = new Set<ModuleKind>(
      modules.value.filter((m) => m.enabled).map((m) => m.module),
    )

    let isSdAgent = false
    if (enabled.has('SERVICE_DESK')) {
      const sd = await SdAccess.resolve(actorId, workspaceId)
      if (!sd.ok) return sd
      isSdAgent = sd.value.isAgent
    }

    const { isPrivileged, permissions } = membership.value
    const types = KNOWLEDGE_SOURCE_TYPES.filter((type) => {
      const meta = KNOWLEDGE_SOURCES[type]
      if (meta.module && !enabled.has(meta.module)) return false
      if (meta.gate === 'wiki' && !wiki.value) return false
      if (meta.gate === 'privileged' && !isPrivileged) return false
      if (!meta.resource || isPrivileged) return true
      return permissions !== null && can(permissions, meta.resource, 'VIEW')
    })

    return ok({ types, isSdAgent, slug: workspace.value.slug })
  },

  /**
   * Both halves of the search over the chunks `query` allows. No permission
   * is decided here: the caller resolved the types and the audience.
   * `actorId` is who the embedding is billed to (`null` = background).
   */
  async retrieve(
    query: KnowledgeChunkQuery,
    text: string,
    actorId: string | null,
  ): Promise<Result<KnowledgeRetrieval>> {
    const startedAt = Date.now()
    const { workspaceId } = query
    const [textHits, embedding] = await Promise.all([
      AiKnowledgeChunkRepository.searchText({ ...query, text }),
      AiKnowledgeEmbeddingService.embedQuery(workspaceId, actorId, text),
    ])
    if (!textHits.ok) return textHits

    let vectorHits: KnowledgeChunkHit[] = []
    let fallback = embedding.reason
    if (embedding.vector) {
      const found = await AiKnowledgeChunkRepository.searchVector({
        ...query,
        vector: embedding.vector,
        model: KNOWLEDGE_EMBEDDING_MODEL.model,
      })
      if (found.ok) {
        vectorHits = found.value.filter(
          (hit) => hit.score >= KNOWLEDGE_MIN_SIMILARITY,
        )
      } else {
        // The text half already answered; degrade instead of failing.
        fallback = 'vector_query_failed'
        logger.warn('ai.knowledge.vector_search_failed', {
          component: 'AiKnowledgeSearchService',
          workspaceId,
          code: found.error.code,
        })
      }
    }
    const mode = embedding.vector && !fallback ? 'hybrid' : 'text'
    const fused = fuseRankings(textHits.value, vectorHits)

    // Never log the query itself: it may carry a name, phone or e-mail.
    logger.info('ai.knowledge.search', {
      component: 'AiKnowledgeSearchService',
      workspaceId,
      mode,
      ...(fallback && { fallback }),
      queryLength: text.length,
      types: query.types.length,
      textCandidates: textHits.value.length,
      vectorCandidates: vectorHits.length,
      results: fused.length,
      tookMs: Date.now() - startedAt,
    })
    return ok({ mode, fallback, fused })
  },

  /** `retrieve` limited to what `actorId` may open. */
  async searchAs(
    actorId: string,
    workspaceId: string,
    input: AiKnowledgeSearchInput,
  ): Promise<Result<PermittedSearch>> {
    const access = await AiKnowledgeSearchService.resolveAccess(
      actorId,
      workspaceId,
    )
    if (!access.ok) return access
    const { isSdAgent, slug } = access.value

    const q = input.q.trim()
    const words = queryWords(q)
    const types = input.sources
      ? access.value.types.filter((t) => input.sources?.includes(t))
      : access.value.types
    if (q.length < 2 || types.length === 0) {
      return ok({ mode: 'text', fallback: null, fused: [], slug, words })
    }

    const found = await AiKnowledgeSearchService.retrieve(
      {
        workspaceId,
        userId: actorId,
        types,
        isSdAgent,
        limit: KNOWLEDGE_CANDIDATES,
      },
      q,
      actorId,
    )
    if (!found.ok) return found
    const visible = await AiKnowledgeSearchService.dropUnviewableTickets(
      actorId,
      workspaceId,
      isSdAgent,
      found.value.fused,
    )
    if (!visible.ok) return visible
    return ok({ ...found.value, fused: visible.value, slug, words })
  },

  /** For a person: one short excerpt per source. */
  async search(
    actorId: string,
    workspaceId: string,
    input: AiKnowledgeSearchInput,
  ): Promise<Result<AiKnowledgeSearchResponseDTO>> {
    const startedAt = Date.now()
    const found = await AiKnowledgeSearchService.searchAs(
      actorId,
      workspaceId,
      input,
    )
    if (!found.ok) return found
    const { mode, fused, slug, words } = found.value
    const best = bestChunkPerSource(
      fused,
      input.limit ?? AI_KNOWLEDGE_DEFAULT_LIMIT,
    )
    return ok({
      query: input.q,
      mode,
      results: best.map((entry) => toAiKnowledgeResultDTO(entry, slug, words)),
      tookMs: Date.now() - startedAt,
    })
  },

  /** For a model: the whole matching chunks, within `chars`. */
  async findPassages(
    actorId: string,
    workspaceId: string,
    input: AiKnowledgeSearchInput,
    chars: number = PASSAGE_CHARS,
  ): Promise<Result<AiKnowledgePassagesDTO>> {
    const found = await AiKnowledgeSearchService.searchAs(
      actorId,
      workspaceId,
      input,
    )
    if (!found.ok) return found
    const { mode, fused, slug, words } = found.value
    const sources = selectPassages(fused, {
      sources: input.limit ?? AI_KNOWLEDGE_DEFAULT_LIMIT,
      chunksPerSource: PASSAGE_CHUNKS_PER_SOURCE,
      chars,
    })
    return ok({
      mode,
      passages: sources.map(({ best, text }) =>
        toAiKnowledgePassageDTO(
          best,
          text || snippetAround(best.content, words, PASSAGE_EXCERPT_CHARS),
          slug,
        ),
      ),
    })
  },

  /**
   * Second gate for requesters: re-checks each ticket against the live row
   * (requester, participants, linked contact — `canViewSdTicket`), so a
   * stale chunk never cites a ticket the requester can no longer open.
   */
  async dropUnviewableTickets(
    actorId: string,
    workspaceId: string,
    isSdAgent: boolean,
    fused: FusedChunk<KnowledgeChunkHit>[],
  ): Promise<Result<FusedChunk<KnowledgeChunkHit>[]>> {
    const ids = [
      ...new Set(
        fused
          .filter((f) => f.chunk.sourceType === 'sd-ticket')
          .map((f) => f.chunk.sourceId),
      ),
    ]
    if (isSdAgent || ids.length === 0) return ok(fused)
    const rows = await SearchSourceRepository.sdTickets(workspaceId, {
      ids,
      take: ids.length,
    })
    if (!rows.ok) return rows
    const allowed = new Set(
      rows.value
        .filter(
          (row) =>
            row.requesterId === actorId ||
            row.participants.some((p) => p.userId === actorId) ||
            row.contact?.userId === actorId,
        )
        .map((row) => row.id),
    )
    return ok(
      fused.filter(
        (f) =>
          f.chunk.sourceType !== 'sd-ticket' || allowed.has(f.chunk.sourceId),
      ),
    )
  },
}
