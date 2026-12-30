/**
 * Metrics of the knowledge search over a set of questions whose right source
 * is known. Pure.
 *
 * `hit` and `reciprocalRank` measure the ranking; `delivered` measures what
 * the model can use: the right source came back *and* the sentence that
 * answers the question is in the text handed to the model.
 */

export interface RetrievalOutcome {
  /** 1-based position of the right source; `null` = not returned. */
  rank: number | null
  /** The sentence with the answer is in the text the model receives. */
  delivered: boolean
}

export interface RetrievalSummary {
  questions: number
  hitAt1: number
  hitAt3: number
  hitAt8: number
  /** Mean reciprocal rank. */
  mrr: number
  delivered: number
}

/** Case, spacing and JSON escapes do not matter when looking for a sentence. */
function comparable(text: string): string {
  return text
    .replace(/\\[nrt]/g, ' ')
    .replace(/\\"/g, '"')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

export function containsEvidence(text: string, evidence: string): boolean {
  return comparable(text).includes(comparable(evidence))
}

export function summarizeRetrieval(
  outcomes: readonly RetrievalOutcome[],
): RetrievalSummary {
  const share = (matches: (o: RetrievalOutcome) => boolean) =>
    outcomes.length === 0
      ? 0
      : outcomes.filter(matches).length / outcomes.length
  const within = (k: number) => share((o) => o.rank !== null && o.rank <= k)
  return {
    questions: outcomes.length,
    hitAt1: within(1),
    hitAt3: within(3),
    hitAt8: within(8),
    mrr:
      outcomes.length === 0
        ? 0
        : outcomes.reduce((sum, o) => sum + (o.rank ? 1 / o.rank : 0), 0) /
          outcomes.length,
    delivered: share((o) => o.delivered),
  }
}
