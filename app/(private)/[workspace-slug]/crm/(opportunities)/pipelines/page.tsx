import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { CrmPipelinesPanel } from '@/app/_components/crm/crm-pipelines-panel'
import { getAuthSession } from '@/src/lib/auth-session'
import { MembershipService } from '@/src/services/membership.service'

export const metadata: Metadata = {
  title: 'Funis | CRM | Steel',
  description: 'Funis de vendas do workspace',
}

export default async function CrmPipelinesPage({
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
      <div className='h-full min-h-0 flex-1 overflow-y-scroll p-6'>
        <CrmPipelinesPanel workspaceId={membership.value.workspaceId} />
      </div>
    </div>
  )
}
