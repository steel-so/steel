import { APOLLO_MAX_IMPORT } from './apollo'
import { APOLLO_PHONE_CREDITS } from './apollo-webhook'

/**
 * Credit estimate of an Apollo import. The people search is free; the cost
 * comes from enrichment (`bulk_match`): about 1 credit per person who is not
 * already a lead (those never reach Apollo), plus 8 per mobile number when
 * phones are revealed. Pure, so the tool and the tests share one table.
 */

export const APOLLO_CREDITS_PER_PERSON = 1

export interface ApolloCostSample {
  checked: number
  /** People of the sample that are not leads yet. */
  new: number
  /** People of the sample Apollo says have (or may have) a direct phone. */
  withPhone: number
}

export interface ApolloCostEstimate {
  /** People the import would take (capped by the search total and the limit). */
  quantity: number
  /** Of `quantity`, how many are expected to be new (not yet leads). */
  estimatedNew: number
  perPersonCredits: number
  perPhoneCredits: number
  revealPhones: boolean
  credits: {
    /** Likely spend: new people only, phones by the sample's phone share. */
    expected: number
    /** Ceiling without phones: new people x 1. */
    maxWithoutPhones: number
    /** Ceiling with a phone for every new person: new people x 9. */
    max: number
  }
}

export function estimateApolloCredits(input: {
  totalEntries: number
  /** People the user wants; defaults to every result. */
  requested?: number
  revealPhones: boolean
  sample: ApolloCostSample
}): ApolloCostEstimate {
  const quantity = Math.max(
    0,
    Math.min(
      input.requested ?? input.totalEntries,
      input.totalEntries,
      APOLLO_MAX_IMPORT,
    ),
  )
  const { checked } = input.sample
  const newShare = checked > 0 ? input.sample.new / checked : 1
  const phoneShare = checked > 0 ? input.sample.withPhone / checked : 1
  const estimatedNew = Math.round(quantity * newShare)
  const expectedPhones = input.revealPhones
    ? Math.round(estimatedNew * phoneShare)
    : 0
  return {
    quantity,
    estimatedNew,
    perPersonCredits: APOLLO_CREDITS_PER_PERSON,
    perPhoneCredits: APOLLO_PHONE_CREDITS,
    revealPhones: input.revealPhones,
    credits: {
      expected:
        estimatedNew * APOLLO_CREDITS_PER_PERSON +
        expectedPhones * APOLLO_PHONE_CREDITS,
      maxWithoutPhones: estimatedNew * APOLLO_CREDITS_PER_PERSON,
      // Already-leads never reach Apollo, so only new people count.
      max: estimatedNew * (APOLLO_CREDITS_PER_PERSON + APOLLO_PHONE_CREDITS),
    },
  }
}
