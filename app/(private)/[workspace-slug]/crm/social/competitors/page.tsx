import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { CrmCompetitorsTable } from '@/app/_components/crm/crm-competitors-table'
import { getAuthSession } from '@/src/lib/auth-session'
import { MembershipService } from '@/src/services/membership.service'

export const metadata: Metadata = {
  title: 'Concorrentes | CRM | Steel',
  description:
    'Perfis sociais de concorrentes com métricas e comparação automáticas',
}

export default async function CrmCompetitorsPage({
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
      <div className='min-h-0 flex-1 p-6'>
        <CrmCompetitorsTable
          workspaceId={membership.value.workspaceId}
          slug={slug}
        />
      </div>
    </div>
  )
}
