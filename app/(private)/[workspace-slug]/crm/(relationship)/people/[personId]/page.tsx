import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { CrmPersonRecord } from '@/app/_components/crm/records/crm-person-record'
import { getAuthSession } from '@/src/lib/auth-session'
import { MembershipService } from '@/src/services/membership.service'

export const metadata: Metadata = {
  title: 'Contato | CRM | Steel',
}

export default async function CrmPersonRecordPage({
  params,
}: {
  params: Promise<{ 'workspace-slug': string; personId: string }>
}) {
  const { 'workspace-slug': slug, personId } = await params

  const session = await getAuthSession()
  if (!session.ok) redirect('/sign-in')

  const membership = await MembershipService.getByUserAndSlug(
    session.value.user.id,
    slug,
  )
  if (!membership.ok || !membership.value) notFound()

  return (
    <CrmPersonRecord
      workspaceId={membership.value.workspaceId}
      slug={slug}
      personId={personId}
    />
  )
}
