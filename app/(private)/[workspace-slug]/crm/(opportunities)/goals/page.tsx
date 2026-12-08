import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { CrmGoalsBoard } from '@/app/_components/crm/goals/crm-goals-board'
import { getAuthSession } from '@/src/lib/auth-session'
import { MembershipService } from '@/src/services/membership.service'

export const metadata: Metadata = {
  title: 'Metas | CRM | Steel',
  description: 'Metas comerciais por vendedor e equipe, progresso e histórico',
}

export default async function CrmGoalsPage({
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
        <CrmGoalsBoard workspaceId={membership.value.workspaceId} />
      </div>
    </div>
  )
}
