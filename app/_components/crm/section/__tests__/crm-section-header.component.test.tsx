import { Copy01Icon } from '@hugeicons-pro/core-stroke-rounded'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const pathname = vi.hoisted(() => ({ value: '/acme/crm/duplicates' }))
vi.mock('next/navigation', () => ({ usePathname: () => pathname.value }))

import { CrmSectionHeader } from '../crm-section-header'

const TABS = [
  { label: 'Leads', href: '/acme/crm/leads' },
  { label: 'Duplicados', href: '/acme/crm/duplicates', icon: Copy01Icon },
]

describe('<CrmSectionHeader />', () => {
  it('marks only the Duplicados tab on the duplicates page', () => {
    render(
      <CrmSectionHeader title='Relacionamento' icon={Copy01Icon} tabs={TABS} />,
    )

    expect(
      screen
        .getByRole('link', { name: 'Duplicados' })
        .getAttribute('aria-current'),
    ).toBe('page')
    expect(
      screen.getByRole('link', { name: 'Leads' }).getAttribute('aria-current'),
    ).toBeNull()
  })
})
