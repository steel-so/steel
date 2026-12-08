import {
  PackageIcon,
  TargetDollarIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import type { ReactNode } from 'react'
import { CrmSectionHeader } from '@/app/_components/crm/section/crm-section-header'

export default async function CrmOpportunitiesLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ 'workspace-slug': string }>
}) {
  const { 'workspace-slug': slug } = await params
  const base = `/${slug}/crm`

  return (
    <div className='flex h-full w-full min-h-0 flex-col'>
      <CrmSectionHeader
        title='Oportunidades'
        icon={TargetDollarIcon}
        tabs={[
          { label: 'Visão geral', href: `${base}/opportunities/overview` },
          {
            label: 'Oportunidades',
            href: `${base}/opportunities`,
            activePaths: [`${base}/pipelines`, `${base}/forecast`],
            icon: TargetDollarIcon,
          },
          {
            label: 'Metas',
            href: `${base}/goals`,
            icon: TargetDollarIcon,
          },
          {
            label: 'Produtos e serviços',
            href: `${base}/products`,
            icon: PackageIcon,
          },
        ]}
      />
      <div className='min-h-0 flex-1'>{children}</div>
    </div>
  )
}
