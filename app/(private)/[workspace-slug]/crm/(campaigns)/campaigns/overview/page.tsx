import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { CrmCampaignsOverview } from '@/app/_components/crm/campaigns/crm-campaigns-overview'
import { getAuthSession } from '@/src/lib/auth-session'
import { MembershipService } from '@/src/services/membership.service'

export const metadata: Metadata = {
  title: 'Campanhas | CRM | Steel',
}

export default async function CrmCampaignsOverviewPage({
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
    <div className='h-full overflow-y-auto'>
      <CrmCampaignsOverview
        workspaceId={membership.value.workspaceId}
        base={`/${slug}/crm`}
      />
    </div>
  )
}
