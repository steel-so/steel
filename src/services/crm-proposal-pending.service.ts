import { CRM_PROPOSAL_PENDING_DAYS_DEFAULT } from '@/src/lib/crm-notification-catalog'
import { ok, type Result } from '@/src/lib/result'
import { CrmProposalPendingRepository } from '@/src/repositories/crm-proposal-pending.repository'
import { CrmNotificationService } from './crm-notification.service'

export interface ProposalPendingScanResult {
  /** Sent/viewed proposals old enough to be pending. */
  pending: number
  /** Notices delivered, held or grouped (a re-run adds 0: it is deduped). */
  notified: number
}

const DAY_MS = 24 * 60 * 60 * 1000
const PAGE_SIZE = 500

/**
 * Daily scan (worker, 09:00 America/Sao_Paulo): a PROPOSAL document sent or
 * viewed with no answer for `proposalPendingDays` (workspace setting, default
 * 3) notifies its owner. Idempotent: the catalog dedupes per document inside
 * a 7-day window, so a second run the same day, or a retry after a crash,
 * sends nothing new, and a proposal still open a week later is reminded again.
 */
export const CrmProposalPendingService = {
  async scan(
    now: Date = new Date(),
  ): Promise<Result<ProposalPendingScanResult>> {
    const total: ProposalPendingScanResult = { pending: 0, notified: 0 }
    // 1 day is the smallest threshold a workspace can set.
    const sentBefore = new Date(now.getTime() - DAY_MS)
    let afterId: string | undefined

    for (;;) {
      const page = await CrmProposalPendingRepository.listPending({
        sentBefore,
        afterId,
        take: PAGE_SIZE,
      })
      if (!page.ok) return page
      if (page.value.length === 0) break

      for (const proposal of page.value) {
        const threshold =
          proposal.proposalPendingDays ?? CRM_PROPOSAL_PENDING_DAYS_DEFAULT
        const days = Math.floor(
          (now.getTime() - proposal.sentAt.getTime()) / DAY_MS,
        )
        if (days < threshold) continue

        total.pending += 1
        const result = await CrmNotificationService.notify(
          'PROPOSAL_PENDING',
          {
            workspaceId: proposal.workspaceId,
            documentId: proposal.id,
            title: proposal.title,
            ownerId: proposal.ownerId,
            reason: 'NO_ANSWER',
            days,
          },
          { now },
        )
        total.notified += result.delivered + result.deferred + result.digested
      }

      afterId = page.value[page.value.length - 1].id
      if (page.value.length < PAGE_SIZE) break
    }
    return ok(total)
  },
}
