'use client'

import Link from 'next/link'

const VIEWS = {
  customers: { label: 'Clientes', path: 'customers' },
  renewals: { label: 'Renovações', path: 'customers/renewals' },
} as const

type ViewId = keyof typeof VIEWS

/**
 * Link to the other customers view (the top "Clientes" tab already covers the
 * current one): from the table to the renewals board and back.
 */
export function CrmCustomerViewTabs({
  slug,
  active,
}: {
  slug: string
  active: ViewId
}) {
  const other: ViewId = active === 'customers' ? 'renewals' : 'customers'
  return (
    <nav aria-label='Visões de clientes' className='flex items-center'>
      <Link
        href={`/${slug}/crm/${VIEWS[other].path}`}
        className='rounded-md px-2.5 py-1 text-sm transition-colors hover:bg-muted'
      >
        {active === 'customers' ? 'Renovações' : '← Clientes'}
      </Link>
    </nav>
  )
}
