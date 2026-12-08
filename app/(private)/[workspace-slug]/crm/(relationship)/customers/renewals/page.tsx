import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { CrmCustomerRenewals } from '@/app/_components/crm/customers/crm-customer-renewals'
import { getAuthSession } from '@/src/lib/auth-session'
import { MembershipService } from '@/src/services/membership.service'

export const metadata: Metadata = {
  title: 'Renovações de clientes | CRM | Steel',
  description: 'Contratos dos clientes a renovar, por faixa de vencimento',
}

export default async function CrmCustomerRenewalsPage({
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
      <div className='min-h-0 flex-1'>
        <CrmCustomerRenewals
          workspaceId={membership.value.workspaceId}
          slug={slug}
        />
      </div>
    </div>
  )
}
