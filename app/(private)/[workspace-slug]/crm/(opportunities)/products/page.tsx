import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { CrmPriceListsPanel } from '@/app/_components/crm/crm-price-lists-panel'
import { CrmProductRelationsPanel } from '@/app/_components/crm/crm-product-relations-panel'
import { CrmProductsTable } from '@/app/_components/crm/crm-products-table'
import { getAuthSession } from '@/src/lib/auth-session'
import { MembershipService } from '@/src/services/membership.service'

export const metadata: Metadata = {
  title: 'Produtos e Serviços | CRM | Steel',
  description: 'Produtos e serviços do workspace',
}

export default async function CrmProductsPage({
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
      <div className='flex justify-end gap-2 px-4 pt-2'>
        <CrmProductRelationsPanel workspaceId={membership.value.workspaceId} />
        <CrmPriceListsPanel workspaceId={membership.value.workspaceId} />
      </div>
      <div className='min-h-0 flex-1'>
        <CrmProductsTable
          workspaceId={membership.value.workspaceId}
          slug={slug}
        />
      </div>
    </div>
  )
}
