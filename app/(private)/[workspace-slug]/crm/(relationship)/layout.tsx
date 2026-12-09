import {
  Building03Icon,
  Copy01Icon,
  UserGroupIcon,
  UserMultipleIcon,
  UserSearch01Icon,
} from '@hugeicons-pro/core-stroke-rounded'
import type { ReactNode } from 'react'
import { CrmSectionHeader } from '@/app/_components/crm/section/crm-section-header'

/**
 * Relacionamento. Order follows the journey of a prospect: a lead is
 * qualified, becomes a contact and, once it buys, a customer; the contact
 * belongs to a company.
 */
export default async function CrmRelationshipLayout({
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
        title='Relacionamento'
        icon={UserMultipleIcon}
        tabs={[
          {
            label: 'Leads',
            href: `${base}/leads`,
            icon: UserSearch01Icon,
          },
          {
            label: 'Contatos',
            href: `${base}/people`,
            icon: UserMultipleIcon,
          },
          {
            label: 'Clientes',
            href: `${base}/customers`,
            icon: UserGroupIcon,
          },
          {
            label: 'Empresas',
            href: `${base}/companies`,
            icon: Building03Icon,
          },
          {
            label: 'Duplicados',
            href: `${base}/duplicates`,
            icon: Copy01Icon,
          },
        ]}
      />
      <div className='min-h-0 flex-1'>{children}</div>
    </div>
  )
}
