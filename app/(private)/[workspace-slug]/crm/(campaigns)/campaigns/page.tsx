import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { CrmCampaignsList } from '@/app/_components/crm/campaigns/crm-campaigns-list'
import { getAuthSession } from '@/src/lib/auth-session'
import { MembershipService } from '@/src/services/membership.service'

export const metadata: Metadata = {
  title: 'Campanhas | CRM | Steel',
  description: 'Campanhas multicanal (e-mail e WhatsApp) do CRM',
}

export default async function CrmCampaignsPage({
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
      <div className='min-h-0 flex-1 overflow-y-auto'>
        <CrmCampaignsList
          workspaceId={membership.value.workspaceId}
          slug={slug}
        />
      </div>
    </div>
  )
}
