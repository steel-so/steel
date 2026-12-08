/** Deal probability override when set, else the pipeline stage default. */
export function effectiveProbability(
  override: number | null | undefined,
  stageProbability: number,
): number {
  return override ?? stageProbability
}

/** amount x probability / 100, rounded to cents; 0 without an amount. */
export function weightedAmount(
  amount: number | null | undefined,
  probability: number,
): number {
  if (!amount) return 0
  return Math.round(amount * probability) / 100
}

export interface CloseDatePolicy {
  warningEnabled: boolean
  /** Late stage = effective probability at or above this percentage. */
  lateStageProbability: number
}

export const CLOSE_DATE_POLICY_DEFAULTS: CloseDatePolicy = {
  warningEnabled: true,
  lateStageProbability: 50,
}

/**
 * Whether to warn that an open deal in a late stage has no close date. The
 * policy only warns: nothing ever blocks the stage change.
 */
export function shouldWarnMissingCloseDate(
  input: {
    closeDate: string | Date | null | undefined
    probability: number
    stageCategory?: string | null
  },
  policy: CloseDatePolicy = CLOSE_DATE_POLICY_DEFAULTS,
): boolean {
  if (!policy.warningEnabled) return false
  if (input.closeDate) return false
  if (input.stageCategory && input.stageCategory !== 'OPEN') return false
  return input.probability >= policy.lateStageProbability
}
