'use client'

import Link from 'next/link'
import { cn } from '@/lib/utils'

const TABS = [
  { id: 'customers', label: 'Clientes', path: 'customers' },
  { id: 'renewals', label: 'Renovações', path: 'customers/renewals' },
] as const

/** Switch between the customers table and the renewals board. */
export function CrmCustomerViewTabs({
  slug,
  active,
}: {
  slug: string
  active: (typeof TABS)[number]['id']
}) {
  return (
    <nav aria-label='Visões de clientes' className='flex items-center gap-1'>
      {TABS.map((tab) => (
        <Link
          key={tab.id}
          href={`/${slug}/crm/${tab.path}`}
          aria-current={active === tab.id ? 'page' : undefined}
          className={cn(
            'rounded-md px-2.5 py-1 text-sm transition-colors hover:bg-muted',
            active === tab.id && 'bg-muted font-medium',
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}
