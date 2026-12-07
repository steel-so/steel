import {
  BinocularsIcon,
  BulbIcon,
  Calendar01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { CrmSidePanel } from '@/app/_components/crm/section/crm-side-panel'
import { CrmCompetitorsPanel } from '@/app/_components/crm/social/crm-competitors-panel'
import { CrmHookVaultPanel } from '@/app/_components/crm/social/crm-hook-vault-panel'
import { CrmSchedulePanel } from '@/app/_components/crm/social/crm-schedule-panel'
import { CrmSocialOverview } from '@/app/_components/crm/social/crm-social-overview'
import { FeatureGate, FeatureUnavailable } from '@/app/_components/feature-gate'
import { getAuthSession } from '@/src/lib/auth-session'
import { MembershipService } from '@/src/services/membership.service'

export const metadata: Metadata = {
  title: 'Redes sociais | CRM | Steel',
  description: 'Visão geral das redes sociais do CRM',
}

export default async function CrmSocialPage({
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
  const workspaceId = membership.value.workspaceId

  return (
    <CrmSidePanel
      storageKey={`steel:crm-social-panel:${workspaceId}`}
      tabs={[
        {
          id: 'competitors',
          label: 'Concorrentes',
          icon: BinocularsIcon,
          content: (
            <CrmCompetitorsPanel workspaceId={workspaceId} slug={slug} />
          ),
        },
        {
          id: 'schedule',
          label: 'Agendar',
          icon: Calendar01Icon,
          content: (
            <FeatureGate
              workspaceId={workspaceId}
              feature='crm.socialPublishing'
              fallback={
                <FeatureUnavailable title='Publicação em redes sociais' />
              }
            >
              <CrmSchedulePanel workspaceId={workspaceId} />
            </FeatureGate>
          ),
        },
        {
          id: 'hooks',
          label: 'Hook Vault',
          icon: BulbIcon,
          content: <CrmHookVaultPanel workspaceId={workspaceId} />,
        },
      ]}
    >
      <CrmSocialOverview
        workspaceId={workspaceId}
        base={`/${slug}/crm/social`}
      />
    </CrmSidePanel>
  )
}
