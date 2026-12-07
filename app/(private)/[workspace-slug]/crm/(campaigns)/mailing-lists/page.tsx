import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { CrmMailingListsTable } from '@/app/_components/crm/crm-mailing-lists-table'
import { getAuthSession } from '@/src/lib/auth-session'
import { MembershipService } from '@/src/services/membership.service'

export const metadata: Metadata = {
  title: 'Listas de e-mail | CRM | Steel',
  description: 'Listas de e-mail do CRM',
}

export default async function CrmMailingListsPage({
  params,
}: {
  params: Promise<{ 'workspace-slug': string }>
}) {
  const { 'workspace-slug': slug } = await params

  const session = await getAuthSession()
  if (!session.ok) redirect('/sign-in')

  const membership = await MembershipService.getByUserAndSlug(
    session.value.user.id,
    slug,
  )
  if (!membership.ok || !membership.value) notFound()

  return (
    <div className='flex h-full w-full min-h-0 flex-col'>
      <div className='min-h-0 flex-1' data-tour='mailing-lists-table'>
        <CrmMailingListsTable
          workspaceId={membership.value.workspaceId}
          slug={slug}
        />
      </div>
    </div>
  )
}
