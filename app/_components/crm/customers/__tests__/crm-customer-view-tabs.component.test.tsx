import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CrmCustomerViewTabs } from '../crm-customer-view-tabs'

describe('CrmCustomerViewTabs', () => {
  it('links from the customers table to the renewals board only', () => {
    render(<CrmCustomerViewTabs slug='acme' active='customers' />)
    expect(
      screen.getByRole('link', { name: 'Renovações' }).getAttribute('href'),
    ).toBe('/acme/crm/customers/renewals')
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })

  it('links from the renewals board back to the customers table', () => {
    render(<CrmCustomerViewTabs slug='acme' active='renewals' />)
    expect(
      screen.getByRole('link', { name: '← Clientes' }).getAttribute('href'),
    ).toBe('/acme/crm/customers')
    expect(screen.getAllByRole('link')).toHaveLength(1)
  })
})
