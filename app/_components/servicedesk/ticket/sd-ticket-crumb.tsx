'use client'

import { HeaderBreadcrumbCrumb } from '@/app/_components/header/breadcrumb-page'
import { useSdTicket } from '@/src/hooks/use-sd-tickets'

/** Breadcrumb of the ticket screen: the ticket key (`REQ-000001`), not the URL segment. */
export function SdTicketCrumb({
  workspaceId,
  ticketRef,
}: {
  workspaceId: string
  ticketRef: string
}) {
  const ticket = useSdTicket(workspaceId, ticketRef)
  return (
    <HeaderBreadcrumbCrumb title={ticket.data?.code ?? ticketRef.toUpperCase()}>
      <span className='text-muted-foreground'>/</span>
    </HeaderBreadcrumbCrumb>
  )
}
