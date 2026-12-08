'use client'

import { Badge } from '@/components/ui/badge'
import {
  type BlockCheckItem,
  useCrmCommunicationBlockCheck,
} from '@/src/hooks/use-crm-communication-block'
import { BLOCK_REASON_LABEL } from '@/src/lib/crm-communication-block/labels'
import type { CrmCommunicationBlockCheckDTO } from '@/types/crm-communication-block'

/** Badge "Bloqueado" of a lead, contact or customer on the blocklist. */
export function BlockedBadge({
  check,
}: {
  check: CrmCommunicationBlockCheckDTO | undefined
}) {
  const match = check?.blockedEmail ?? check?.blockedPhone
  if (!match) return null
  return (
    <Badge
      variant='destructive'
      data-testid='blocked-badge'
      title={`Lista de bloqueio: ${BLOCK_REASON_LABEL[match.reason]}`}
    >
      Bloqueado
    </Badge>
  )
}

/**
 * Badge for one record (detail pages) — a single lookup by e-mail/phone.
 */
export function RecordBlockedBadge({
  workspaceId,
  email,
  phone,
}: {
  workspaceId: string
  email?: string | null
  phone?: string | null
}) {
  const { data } = useCrmCommunicationBlockCheck(workspaceId, [
    { key: 'record', email, phone },
  ])
  return <BlockedBadge check={data?.record} />
}

/**
 * Badges for the rows of a list: one request for the visible page. Use
 * `blocked[row.id]` with `<BlockedBadge />`.
 */
export function useBlockedRows(workspaceId: string, items: BlockCheckItem[]) {
  const { data } = useCrmCommunicationBlockCheck(workspaceId, items)
  return data ?? {}
}
