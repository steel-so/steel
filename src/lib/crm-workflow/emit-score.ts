export type LeadScoreMove = {
  workspaceId: string
  leadId: string
  previousScore: number
  newScore: number
  /** Where the move came from: a signal kind, a scoring rule or a manual edit. */
  reason: string
  /** Unique per score event: the same event never fires a workflow twice. */
  eventKey: string
}

/**
 * Tells the workflows that a lead's score moved. A move that left the score
 * where it was (clamped at zero, or a zero-point rule) is not an event. The
 * workflow's operator (any change, crossed a limit...) decides what to do with
 * it, so the threshold logic lives in the trigger filter, not in the hosts.
 */
export async function emitLeadScoreChanged(move: LeadScoreMove): Promise<void> {
  if (move.previousScore === move.newScore) return
  try {
    // Loaded on demand: repositories call this, and the emit pulls the services.
    const { emitWorkflowTrigger } = await import('@/src/lib/crm-workflow/emit')
    await emitWorkflowTrigger('lead-score-changed', {
      workspaceId: move.workspaceId,
      refId: `${move.leadId}:${move.eventKey}`,
      entityId: move.leadId,
      leadId: move.leadId,
      source: 'system',
      data: {
        previousScore: move.previousScore,
        newScore: move.newScore,
        delta: move.newScore - move.previousScore,
        reason: move.reason,
      },
    })
  } catch {
    // Automation is best-effort: the score move itself is already stored.
  }
}
