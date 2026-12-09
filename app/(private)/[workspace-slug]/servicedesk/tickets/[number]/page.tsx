import { Ticket01Icon } from '@hugeicons-pro/core-stroke-rounded'
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'
import { loadSdDirectoryContext } from '@/app/_components/servicedesk/directory/sd-directory-context'
import { SdPageShell } from '@/app/_components/servicedesk/shell/sd-page-shell'
import { SdTicketCrumb } from '@/app/_components/servicedesk/ticket/sd-ticket-crumb'
import { SdTicketScreen } from '@/app/_components/servicedesk/ticket/sd-ticket-screen'
import { getAuthSession } from '@/src/lib/auth-session'
import { SdTicketService } from '@/src/services/sd-ticket.service'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ 'workspace-slug': string; number: string }>
}): Promise<Metadata> {
  const { 'workspace-slug': slug, number } = await params
  const ref = decodeURIComponent(number)
  const ctx = await loadSdDirectoryContext(slug)
  const session = await getAuthSession()
  const ticket =
    ctx && session.ok
      ? await SdTicketService.get(session.value.user.id, ctx.workspaceId, ref)
      : null
  const code = ticket?.ok ? ticket.value.code : ref.toUpperCase()
  return {
    title: `${code} | ServiceDesk | Steel`,
    description: 'Tela do chamado do ServiceDesk',
  }
}

/** Aceita número (`123`), código (`INC-000123`) ou id na URL. */
export default async function SdTicketPage({
  params,
}: {
  params: Promise<{ 'workspace-slug': string; number: string }>
}) {
  const { 'workspace-slug': slug, number } = await params
  const ctx = await loadSdDirectoryContext(slug)
  if (!ctx) notFound()
  const ref = decodeURIComponent(number)
  // Solicitantes acompanham o chamado pelo portal.
  if (!ctx.isAgent) {
    redirect(`/${slug}/servicedesk/portal/tickets/${encodeURIComponent(ref)}`)
  }

  return (
    <SdPageShell
      slug={slug}
      title='Chamados'
      icon={Ticket01Icon}
      isAgent={ctx.isAgent}
      crumbs={<SdTicketCrumb workspaceId={ctx.workspaceId} ticketRef={ref} />}
    >
      <Suspense>
        <SdTicketScreen
          workspaceId={ctx.workspaceId}
          slug={slug}
          ticketRef={ref}
        />
      </Suspense>
    </SdPageShell>
  )
}
