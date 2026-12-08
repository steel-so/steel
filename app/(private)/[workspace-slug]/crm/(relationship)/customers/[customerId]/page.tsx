import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { CrmCustomerRecord } from '@/app/_components/crm/customers/crm-customer-record'
import { getAuthSession } from '@/src/lib/auth-session'
import { MembershipService } from '@/src/services/membership.service'

export const metadata: Metadata = {
  title: 'Cliente | CRM | Steel',
}

export default async function CrmCustomerRecordPage({
  params,
}: {
  params: Promise<{ 'workspace-slug': string; customerId: string }>
}) {
  const { 'workspace-slug': slug, customerId } = await params

  const session = await getAuthSession()
  if (!session.ok) redirect('/sign-in')

  const membership = await MembershipService.getByUserAndSlug(
    session.value.user.id,
    slug,
  )
  if (!membership.ok || !membership.value) notFound()

  return (
    <CrmCustomerRecord
      workspaceId={membership.value.workspaceId}
      slug={slug}
      customerId={customerId}
    />
  )
}
