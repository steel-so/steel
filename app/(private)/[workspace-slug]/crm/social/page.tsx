import {
  BinocularsIcon,
  BulbIcon,
  Calendar01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { CrmCompetitorsTable } from '@/app/_components/crm/crm-competitors-table'
import { CrmHookVaultTable } from '@/app/_components/crm/crm-hook-vault-table'
import { CrmSocialScheduleStudio } from '@/app/_components/crm/crm-social-schedule-studio'
import { CrmSidePanel } from '@/app/_components/crm/section/crm-side-panel'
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
      wideTabs={['schedule', 'competitors', 'hooks']}
      tabs={[
        {
          id: 'competitors',
          label: 'Concorrentes',
          icon: BinocularsIcon,
          content: (
            <CrmCompetitorsTable workspaceId={workspaceId} slug={slug} />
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
              <CrmSocialScheduleStudio workspaceId={workspaceId} />
            </FeatureGate>
          ),
        },
        {
          id: 'hooks',
          label: 'Hook Vault',
          icon: BulbIcon,
          content: <CrmHookVaultTable workspaceId={workspaceId} slug={slug} />,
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
