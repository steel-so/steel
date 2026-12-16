import type { ApolloKeyword } from '@prisma/client'
import { notFound } from '@/src/errors'
import { recordAdminAction } from '@/src/lib/admin-audit'
import { err, ok, type Result } from '@/src/lib/result'
import { ApolloKeywordRepository } from '@/src/repositories/apollo-keyword.repository'
import {
  ApolloSegmentRepository,
  type ApolloSegmentWithCounts,
} from '@/src/repositories/apollo-segment.repository'
import type {
  UpdateApolloKeywordInput,
  UpdateApolloSegmentInput,
} from '@/src/schemas/apollo-catalog.schema'
import type {
  AdminApolloKeywordDTO,
  AdminApolloSegmentDTO,
} from '@/types/apollo-catalog'
import {
  type ApolloSegmentSeedSummary,
  ApolloSegmentSeedService,
} from './apollo-segment-seed.service'
import { assertPlatformAdmin } from './authz'

function toSegmentDTO(
  segment: ApolloSegmentWithCounts,
): AdminApolloSegmentDTO {
  return {
    id: segment.id,
    slug: segment.slug,
    name: segment.name,
    synonyms: segment.synonyms,
    naicsCodes: segment.naicsCodes,
    sicCodes: segment.sicCodes,
    active: segment.active,
    keywordCount: segment.keywordCount,
    activeKeywordCount: segment.activeKeywordCount,
    updatedAt: segment.updatedAt.toISOString(),
  }
}

function toKeywordDTO(keyword: ApolloKeyword): AdminApolloKeywordDTO {
  return {
    id: keyword.id,
    term: keyword.term,
    origin: keyword.origin,
    status: keyword.status,
    lastCount: keyword.lastCount,
    lastCountAt: keyword.lastCountAt?.toISOString() ?? null,
  }
}

/**
 * Admin of the GLOBAL Apollo segment catalog (`/admin/apollo-segments`).
 * The catalog is platform data, not workspace data, so every method is
 * deny-by-default behind the platform admin check.
 */
export const AdminApolloCatalogService = {
  async listSegments(
    actorId: string,
  ): Promise<Result<AdminApolloSegmentDTO[]>> {
    const admin = await assertPlatformAdmin(actorId)
    if (!admin.ok) return admin
    const segments = await ApolloSegmentRepository.listWithCounts()
    if (!segments.ok) return segments
    return ok(segments.value.map(toSegmentDTO))
  },

  async updateSegment(
    actorId: string,
    id: string,
    input: UpdateApolloSegmentInput,
  ): Promise<Result<AdminApolloSegmentDTO>> {
    const admin = await assertPlatformAdmin(actorId)
    if (!admin.ok) return admin

    const current = await ApolloSegmentRepository.findById(id)
    if (!current.ok) return current
    if (!current.value) return err(notFound('ApolloSegment'))

    const updated = await ApolloSegmentRepository.update(id, input)
    if (!updated.ok) return updated
    const all = await ApolloSegmentRepository.listWithCounts()
    if (!all.ok) return all
    const counted = all.value.find((s) => s.id === id)
    if (!counted) return err(notFound('ApolloSegment'))

    await recordAdminAction({
      actor: admin.value,
      action: 'apollo_segment.update',
      audit: { entity: 'apollo_catalog', action: 'update' },
      targetType: 'platform',
      targetId: id,
      targetLabel: current.value.slug,
      meta: { changes: input },
    })
    return ok(toSegmentDTO(counted))
  },

  async listKeywords(
    actorId: string,
    segmentId: string,
  ): Promise<Result<AdminApolloKeywordDTO[]>> {
    const admin = await assertPlatformAdmin(actorId)
    if (!admin.ok) return admin
    const keywords = await ApolloKeywordRepository.list({ segmentId })
    if (!keywords.ok) return keywords
    return ok(keywords.value.map(toKeywordDTO))
  },

  async updateKeyword(
    actorId: string,
    id: string,
    input: UpdateApolloKeywordInput,
  ): Promise<Result<AdminApolloKeywordDTO>> {
    const admin = await assertPlatformAdmin(actorId)
    if (!admin.ok) return admin

    const current = await ApolloKeywordRepository.findById(id)
    if (!current.ok) return current
    if (!current.value) return err(notFound('ApolloKeyword'))

    const updated = await ApolloKeywordRepository.update(id, input)
    if (!updated.ok) return updated

    await recordAdminAction({
      actor: admin.value,
      action: 'apollo_keyword.update',
      audit: { entity: 'apollo_catalog', action: 'update' },
      targetType: 'platform',
      targetId: id,
      targetLabel: current.value.normalizedTerm,
      meta: { status: input.status },
    })
    return ok(toKeywordDTO(updated.value))
  },
  /**
   * Loads the initial candidate segments (same service as the pnpm script).
   * Idempotent: existing segments and keywords, including DISABLED ones, are
   * never changed, so only what is missing is created.
   */
  async seed(actorId: string): Promise<Result<ApolloSegmentSeedSummary>> {
    const admin = await assertPlatformAdmin(actorId)
    if (!admin.ok) return admin

    const summary = await ApolloSegmentSeedService.seed()
    if (!summary.ok) return summary

    await recordAdminAction({
      actor: admin.value,
      action: 'apollo_catalog.seed',
      audit: { entity: 'apollo_catalog', action: 'create' },
      targetType: 'platform',
      targetId: 'apollo_catalog',
      targetLabel: 'apollo-segments',
      meta: {
        segments: summary.value.segments,
        keywordsCreated: summary.value.keywordsCreated,
      },
    })
    return ok(summary.value)
  },
}
