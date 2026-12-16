import { APOLLO_SEGMENT_SEEDS } from '@/src/lib/integrations/apollo-seed-segments'
import { ok, type Result } from '@/src/lib/result'
import { ApolloKeywordRepository } from '@/src/repositories/apollo-keyword.repository'
import { ApolloSegmentRepository } from '@/src/repositories/apollo-segment.repository'

export type ApolloSegmentSeedSummary = {
  segments: number
  keywordsCreated: number
}

export const ApolloSegmentSeedService = {
  /**
   * Idempotent. Creates the candidate segments INACTIVE (pending the member's
   * review) with their SEED keywords. Existing segments are left untouched
   * (admin edits and the review state survive) and duplicate keywords are
   * skipped, so running it again changes nothing.
   */
  async seed(): Promise<Result<ApolloSegmentSeedSummary>> {
    let segments = 0
    let keywordsCreated = 0
    for (const entry of APOLLO_SEGMENT_SEEDS) {
      const segment = await ApolloSegmentRepository.createIfMissing({
        slug: entry.slug,
        name: entry.name,
        synonyms: entry.synonyms,
        naicsCodes: entry.naicsCodes,
        sicCodes: entry.sicCodes,
        active: false,
      })
      if (!segment.ok) return segment
      segments += 1
      const created = await ApolloKeywordRepository.addMany(
        entry.keywords,
        'SEED',
        segment.value.id,
      )
      if (!created.ok) return created
      keywordsCreated += created.value
    }
    return ok({ segments, keywordsCreated })
  },
}
