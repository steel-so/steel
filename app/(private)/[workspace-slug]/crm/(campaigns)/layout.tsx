import {
  Mail01Icon,
  Megaphone01Icon,
  NewsIcon,
  UserGroup02Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import type { ReactNode } from 'react'
import { CrmSectionHeader } from '@/app/_components/crm/section/crm-section-header'

export default async function CrmCampaignsLayout({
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
        title='Campanhas'
        icon={Megaphone01Icon}
        tabs={[
          { label: 'Visão geral', href: `${base}/campaigns/overview` },
          {
            label: 'Campanhas',
            href: `${base}/campaigns`,
            activePaths: [`${base}/email-campaigns`],
            icon: Megaphone01Icon,
          },
          { label: 'Newsletter', href: `${base}/newsletters`, icon: NewsIcon },
          {
            label: 'Templates',
            href: `${base}/email-templates`,
            icon: Mail01Icon,
          },
          {
            label: 'Listas',
            href: `${base}/mailing-lists`,
            activePaths: [`${base}/segments`],
            icon: UserGroup02Icon,
          },
        ]}
      />
      <div className='min-h-0 flex-1'>{children}</div>
    </div>
  )
}
