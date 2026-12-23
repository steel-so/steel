import { APOLLO_MAX_IMPORT } from './apollo'
import { APOLLO_CREDITS_PER_PERSON } from './apollo-cost'
import { APOLLO_PHONE_CREDITS } from './apollo-webhook'

/**
 * Ceilings of an Apollo import proposed by the Steel AI (ADR 0078). They are
 * tighter than the manual import (`APOLLO_MAX_IMPORT`) because the model
 * decides the quantity: a proposal above any of them is refused before a
 * confirmation is even offered, and checked again when the human confirms.
 * Change them here only.
 */

/** People a single AI-proposed import may bring. */
export const APOLLO_AI_IMPORT_MAX_CONTACTS = Math.min(200, APOLLO_MAX_IMPORT)

/** Credit ceiling (worst case) of a single AI-proposed import. */
export const APOLLO_AI_IMPORT_MAX_CREDITS = 10_000

/** Search pages (100 people each) read to find the new people to import. */
export const APOLLO_AI_IMPORT_MAX_PAGES = 10

/**
 * Worst-case credits for `newPeople`: 1 per person, plus 8 per mobile number
 * only when phones are revealed.
 */
export function apolloImportCreditCeiling(
  newPeople: number,
  revealPhones: boolean,
): number {
  return (
    newPeople *
    (APOLLO_CREDITS_PER_PERSON + (revealPhones ? APOLLO_PHONE_CREDITS : 0))
  )
}
