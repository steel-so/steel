import type { ApolloSegment } from '@prisma/client'
import { scoreSegment } from '@/src/lib/integrations/apollo-catalog'
import { ok, type Result } from '@/src/lib/result'
import { ApolloKeywordRepository } from '@/src/repositories/apollo-keyword.repository'
import { ApolloSegmentRepository } from '@/src/repositories/apollo-segment.repository'

export interface ResolvedApolloSegment {
  keywords: string[]
  naicsCodes: string[]
  sicCodes: string[]
  /** The segments the text fell into (empty when nothing matched). */
  segments: Array<{ slug: string; name: string }>
}

const EMPTY: ResolvedApolloSegment = {
  keywords: [],
  naicsCodes: [],
  sicCodes: [],
  segments: [],
}

function unique(values: string[]): string[] {
  return [...new Set(values)]
}

/**
 * Turns a free word ("saude", "Hospital") into search terms. Reads the GLOBAL
 * catalog: only reviewed (active) segments count, and only ACTIVE (validated)
 * keywords are suggested.
 */
export const ApolloSegmentService = {
  async resolve(text: string): Promise<Result<ResolvedApolloSegment>> {
    if (!text.trim()) return ok(EMPTY)
    const segments = await ApolloSegmentRepository.list(true)
    if (!segments.ok) return segments

    const scored = segments.value
      .map((segment) => ({ segment, score: scoreSegment(text, segment) }))
      .filter((entry) => entry.score > 0)
    if (scored.length === 0) return ok(EMPTY)

    // Only the best tier: an exact "saude" must not drag fuzzy neighbors in.
    const best = Math.max(...scored.map((entry) => entry.score))
    const matched: ApolloSegment[] = scored
      .filter((entry) => entry.score === best)
      .map((entry) => entry.segment)

    const keywords: string[] = []
    for (const segment of matched) {
      const rows = await ApolloKeywordRepository.list({
        segmentId: segment.id,
        status: 'ACTIVE',
      })
      if (!rows.ok) return rows
      for (const row of rows.value) {
        // Only validated keywords: PENDING (never counted), INACTIVE (count 0)
        // and DISABLED (admin) are never suggested.
        if (row.status === 'ACTIVE') keywords.push(row.term)
      }
    }
    return ok({
      keywords: unique(keywords),
      naicsCodes: unique(matched.flatMap((s) => s.naicsCodes)),
      sicCodes: unique(matched.flatMap((s) => s.sicCodes)),
      segments: matched.map((s) => ({ slug: s.slug, name: s.name })),
    })
  },
  /** Active catalog segments (name + slug) to offer when a search needs one. */
  async listActive(
    limit = 15,
  ): Promise<Result<Array<{ slug: string; name: string }>>> {
    const segments = await ApolloSegmentRepository.list(true)
    if (!segments.ok) return segments
    return ok(
      segments.value
        .slice(0, limit)
        .map((segment) => ({ slug: segment.slug, name: segment.name })),
    )
  },
}
