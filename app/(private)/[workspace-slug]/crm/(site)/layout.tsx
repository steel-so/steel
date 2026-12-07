import {
  Analytics01Icon,
  FormIcon,
  Megaphone01Icon,
  PaintBoardIcon,
  StarIcon,
  UserCircleIcon,
  WebDesign01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import type { ReactNode } from 'react'
import { CrmSectionHeader } from '@/app/_components/crm/section/crm-section-header'

export default async function CrmSiteLayout({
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
        title='Site'
        icon={WebDesign01Icon}
        tabs={[
          { label: 'Visão geral', href: `${base}/site` },
          { label: 'Sites', href: `${base}/sites`, icon: WebDesign01Icon },
          {
            label: 'Google Analytics',
            href: `${base}/site/google-analytics`,
            icon: Analytics01Icon,
          },
          {
            label: 'Google Ads',
            href: `${base}/site/google-ads`,
            icon: Megaphone01Icon,
          },
          { label: 'Banners', href: `${base}/banners`, icon: PaintBoardIcon },
          {
            label: 'Perfil da empresa',
            href: `${base}/google/profile`,
            activePaths: [`${base}/google/maps`],
            icon: UserCircleIcon,
          },
          {
            label: 'Avaliações',
            href: `${base}/google/reviews`,
            icon: StarIcon,
          },
          { label: 'Formulários', href: `${base}/forms`, icon: FormIcon },
        ]}
      />
      <div className='min-h-0 flex-1'>{children}</div>
    </div>
  )
}
