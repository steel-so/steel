import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { GoogleMapsScreen } from '@/app/_components/crm/google/google-maps-view'
import { getAuthSession } from '@/src/lib/auth-session'
import { MembershipService } from '@/src/services/membership.service'

export const metadata: Metadata = {
  title: 'Google Maps | CRM | Steel',
  description:
    'Seu local no Google Maps: links de avaliação e rotas, e desempenho por período',
}

export default async function CrmGoogleMapsPage({
  params,
  searchParams,
}: {
  params: Promise<{ 'workspace-slug': string }>
  searchParams: Promise<{ google?: string; reason?: string }>
}) {
  const { 'workspace-slug': slug } = await params
  const query = await searchParams

  const session = await getAuthSession()
  if (!session.ok) redirect('/sign-in')

  const membership = await MembershipService.getByUserAndSlug(
    session.value.user.id,
    slug,
  )
  if (!membership.ok || !membership.value) notFound()

  return (
    <div className='flex h-full w-full min-h-0 flex-col'>
      <div className='min-h-0 flex-1 overflow-y-auto p-4 sm:p-6'>
        <GoogleMapsScreen
          workspaceId={membership.value.workspaceId}
          failureReason={
            query.google === 'error' ? (query.reason ?? 'unknown') : null
          }
        />
      </div>
    </div>
  )
}
