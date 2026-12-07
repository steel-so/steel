import {
  Facebook01Icon,
  InstagramIcon,
  Share08Icon,
  TiktokIcon,
  YoutubeIcon,
} from '@hugeicons-pro/core-stroke-rounded'
import type { ReactNode } from 'react'
import { CrmSectionHeader } from '@/app/_components/crm/section/crm-section-header'

export default async function CrmSocialLayout({
  children,
  params,
}: {
  children: ReactNode
  params: Promise<{ 'workspace-slug': string }>
}) {
  const { 'workspace-slug': slug } = await params
  const base = `/${slug}/crm/social`

  return (
    <div className='flex h-full w-full min-h-0 flex-col'>
      <CrmSectionHeader
        title='Redes sociais'
        icon={Share08Icon}
        tabs={[
          { label: 'Visão geral', href: base },
          {
            label: 'Instagram',
            href: `${base}/instagram`,
            icon: InstagramIcon,
          },
          {
            label: 'Facebook',
            href: `${base}/facebook`,
            icon: Facebook01Icon,
          },
          { label: 'YouTube', href: `${base}/youtube`, icon: YoutubeIcon },
          { label: 'TikTok', href: `${base}/tiktok`, icon: TiktokIcon },
        ]}
      />
      <div className='min-h-0 flex-1'>{children}</div>
    </div>
  )
}
