import { ChartHistogramIcon } from '@hugeicons-pro/core-stroke-rounded'
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { Suspense } from 'react'
import { CrmStandardReport } from '@/app/_components/crm/reports/crm-standard-report'
import {
  HeaderBreadcrumbCrumb,
  HeaderBreadcrumbList,
} from '@/app/_components/header/breadcrumb-page'
import HeaderInternalNavigation from '@/app/_components/header/header-internal-navigation'
import { SteelIcon } from '@/components/icon/icon'
import { getAuthSession } from '@/src/lib/auth-session'
import { findCrmReport } from '@/src/lib/crm-reports/registry'
import { MembershipService } from '@/src/services/membership.service'

export const metadata: Metadata = {
  title: 'Relatório | CRM | Steel',
  description: 'Relatório do CRM com filtros e exportação',
}

export default async function CrmStandardReportPage({
  params,
}: {
  params: Promise<{ 'workspace-slug': string; reportId: string }>
}) {
  const { 'workspace-slug': slug, reportId } = await params

  const session = await getAuthSession()
  if (!session.ok) redirect('/sign-in')

  const membership = await MembershipService.getByUserAndSlug(
    session.value.user.id,
    slug,
  )
  if (!membership.ok || !membership.value) notFound()

  const definition = findCrmReport(reportId)
  if (!definition) notFound()

  return (
    <div className='flex h-full w-full min-h-0 flex-col'>
      <HeaderInternalNavigation>
        <HeaderBreadcrumbList>
          <HeaderBreadcrumbCrumb title='Relatórios'>
            <SteelIcon
              icon={ChartHistogramIcon}
              strokeWidth={2}
              className='text-primary'
            />
          </HeaderBreadcrumbCrumb>
          <HeaderBreadcrumbCrumb title={definition.title}>
            {null}
          </HeaderBreadcrumbCrumb>
        </HeaderBreadcrumbList>
      </HeaderInternalNavigation>
      <div className='min-h-0 flex-1 overflow-y-auto'>
        <Suspense>
          <CrmStandardReport
            workspaceId={membership.value.workspaceId}
            slug={slug}
            reportKey={reportId}
          />
        </Suspense>
      </div>
    </div>
  )
}
