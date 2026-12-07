import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { CrmLeadRecord } from '@/app/_components/crm/records/crm-lead-record'
import { getAuthSession } from '@/src/lib/auth-session'
import { MembershipService } from '@/src/services/membership.service'

export const metadata: Metadata = {
  title: 'Lead | CRM | Steel',
}

export default async function CrmLeadRecordPage({
  params,
}: {
  params: Promise<{ 'workspace-slug': string; leadId: string }>
}) {
  const { 'workspace-slug': slug, leadId } = await params

  const session = await getAuthSession()
  if (!session.ok) redirect('/sign-in')

  const membership = await MembershipService.getByUserAndSlug(
    session.value.user.id,
    slug,
  )
  if (!membership.ok || !membership.value) notFound()

  return (
    <CrmLeadRecord
      workspaceId={membership.value.workspaceId}
      slug={slug}
      leadId={leadId}
    />
  )
}
