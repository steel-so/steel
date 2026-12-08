import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { CrmLeadWorkspace } from '@/app/_components/crm/records/crm-lead-workspace'
import { getAuthSession } from '@/src/lib/auth-session'
import { parseLeadListFilters } from '@/src/lib/crm-lead-list-filters'
import { MembershipService } from '@/src/services/membership.service'

export const metadata: Metadata = {
  title: 'Leads | CRM | Steel',
  description: 'Leads do workspace',
}

export default async function CrmLeadsPage({
  params,
  searchParams,
}: {
  params: Promise<{ 'workspace-slug': string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { 'workspace-slug': slug } = await params
  const initialFilters = parseLeadListFilters(await searchParams)

  const session = await getAuthSession()
  if (!session.ok) redirect('/sign-in')

  const membership = await MembershipService.getByUserAndSlug(
    session.value.user.id,
    slug,
  )
  if (!membership.ok || !membership.value) notFound()

  return (
    <div className='flex h-full w-full min-h-0 flex-col'>
      <div className='min-h-0 flex-1'>
        <CrmLeadWorkspace
          workspaceId={membership.value.workspaceId}
          slug={slug}
          initialFilters={initialFilters}
        />
      </div>
    </div>
  )
}
