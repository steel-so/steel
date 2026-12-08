import { describe, expect, it } from 'vitest'
import { buildCampaignAudience } from '@/src/lib/crm-campaign/audience'
import {
  type CustomerAudienceRecord,
  type CustomerContractRecord,
  customerContractVariables,
  customerMatchesFilters,
  customerToCandidate,
  resolveCustomerCandidates,
  withVariableFallbacks,
} from '@/src/lib/crm-campaign/customer-audience'
import { CrmCampaignCustomerFiltersSchema } from '@/src/schemas/crm-customer-campaign.schema'

const NOW = new Date('2026-12-20T12:00:00.000Z')
const DAY = 86_400_000
const daysFromNow = (n: number) => new Date(NOW.getTime() + n * DAY)

const NO_OPT_OUTS = {
  emails: new Set<string>(),
  personIds: new Set<string>(),
  waIds: new Set<string>(),
}

function filters(input: Record<string, unknown> = {}) {
  return CrmCampaignCustomerFiltersSchema.parse(input)
}

function contract(
  overrides: Partial<CustomerContractRecord> = {},
): CustomerContractRecord {
  return {
    productId: 'prod1',
    name: 'Plano Pro',
    status: 'ACTIVE',
    endDate: null,
    renewalDate: null,
    ...overrides,
  }
}

function customer(
  overrides: Partial<CustomerAudienceRecord> = {},
): CustomerAudienceRecord {
  return {
    id: 'cu1',
    status: 'ACTIVE',
    customerSince: new Date('2026-01-10T12:00:00.000Z'),
    lastActivityAt: daysFromNow(-5),
    accountOwnerId: 'owner1',
    sourceLeadId: null,
    person: {
      id: 'p1',
      name: 'Maria Souza',
      emails: ['maria@acme.com'],
      phones: ['+55 11 99999-0000'],
    },
    company: null,
    contracts: [contract()],
    ...overrides,
  }
}

describe('customerMatchesFilters', () => {
  it('should match every customer with no filters', () => {
    expect(customerMatchesFilters(customer(), filters(), NOW)).toBe(true)
  })

  it('should filter by status, treating an empty list as both', () => {
    const inactive = customer({ status: 'INACTIVE' })
    expect(
      customerMatchesFilters(inactive, filters({ statuses: ['ACTIVE'] }), NOW),
    ).toBe(false)
    expect(
      customerMatchesFilters(
        inactive,
        filters({ statuses: ['INACTIVE'] }),
        NOW,
      ),
    ).toBe(true)
    expect(customerMatchesFilters(inactive, filters(), NOW)).toBe(true)
  })

  it('should filter by contracted product, whatever the contract status', () => {
    const expired = customer({ contracts: [contract({ status: 'EXPIRED' })] })
    expect(
      customerMatchesFilters(expired, filters({ productIds: ['prod1'] }), NOW),
    ).toBe(true)
    expect(
      customerMatchesFilters(expired, filters({ productIds: ['other'] }), NOW),
    ).toBe(false)
  })

  it('should match a live contract due within N days', () => {
    const soon = customer({
      contracts: [contract({ renewalDate: daysFromNow(10) })],
    })
    const later = customer({
      contracts: [contract({ renewalDate: daysFromNow(90) })],
    })
    const f = filters({ contractExpiringInDays: 30 })
    expect(customerMatchesFilters(soon, f, NOW)).toBe(true)
    expect(customerMatchesFilters(later, f, NOW)).toBe(false)
  })

  it('should not count an already expired contract as expiring', () => {
    const expired = customer({
      contracts: [contract({ status: 'EXPIRED', endDate: daysFromNow(-3) })],
    })
    expect(
      customerMatchesFilters(
        expired,
        filters({ contractExpiringInDays: 30 }),
        NOW,
      ),
    ).toBe(false)
  })

  it('should match expired contracts only when no live one is left', () => {
    const onlyExpired = customer({
      contracts: [contract({ status: 'EXPIRED' })],
    })
    const renewed = customer({
      contracts: [contract({ status: 'EXPIRED' }), contract()],
    })
    const pastEnd = customer({
      contracts: [contract({ endDate: daysFromNow(-1) })],
    })
    const f = filters({ contractExpired: true })
    expect(customerMatchesFilters(onlyExpired, f, NOW)).toBe(true)
    expect(customerMatchesFilters(pastEnd, f, NOW)).toBe(true)
    expect(customerMatchesFilters(renewed, f, NOW)).toBe(false)
  })

  it('should filter by days without activity', () => {
    const dormant = customer({ lastActivityAt: daysFromNow(-100) })
    const f = filters({ noActivityDays: 60 })
    expect(customerMatchesFilters(dormant, f, NOW)).toBe(true)
    expect(customerMatchesFilters(customer(), f, NOW)).toBe(false)
  })

  describe('at risk', () => {
    const f = filters({ atRisk: true })

    it('should keep active customers with no activity for 60 days', () => {
      const dormant = customer({ lastActivityAt: daysFromNow(-61) })
      expect(customerMatchesFilters(dormant, f, NOW)).toBe(true)
    })

    it('should keep active customers whose only contract expired', () => {
      const expired = customer({
        contracts: [contract({ status: 'EXPIRED' })],
      })
      expect(customerMatchesFilters(expired, f, NOW)).toBe(true)
    })

    it('should skip healthy and inactive customers', () => {
      expect(customerMatchesFilters(customer(), f, NOW)).toBe(false)
      expect(
        customerMatchesFilters(
          customer({ status: 'INACTIVE', lastActivityAt: daysFromNow(-200) }),
          f,
          NOW,
        ),
      ).toBe(false)
    })

    it('should use noActivityDays only as the risk threshold', () => {
      const expiredButBusy = customer({
        contracts: [contract({ status: 'EXPIRED' })],
        lastActivityAt: daysFromNow(-2),
      })
      expect(
        customerMatchesFilters(
          expiredButBusy,
          filters({ atRisk: true, noActivityDays: 30 }),
          NOW,
        ),
      ).toBe(true)
      const dormant = customer({ lastActivityAt: daysFromNow(-20) })
      expect(
        customerMatchesFilters(
          dormant,
          filters({ atRisk: true, noActivityDays: 30 }),
          NOW,
        ),
      ).toBe(false)
    })
  })

  it('should filter by customer since, inclusive, in Sao Paulo time', () => {
    const c = customer({ customerSince: new Date('2026-03-01T02:30:00.000Z') })
    // 2026-03-01T02:30Z is still Feb 28 in Sao Paulo (-03:00).
    expect(
      customerMatchesFilters(
        c,
        filters({ customerSinceTo: '2026-02-28' }),
        NOW,
      ),
    ).toBe(true)
    expect(
      customerMatchesFilters(
        c,
        filters({ customerSinceFrom: '2026-03-01' }),
        NOW,
      ),
    ).toBe(false)
    expect(
      customerMatchesFilters(
        c,
        filters({
          customerSinceFrom: '2026-02-01',
          customerSinceTo: '2026-02-28',
        }),
        NOW,
      ),
    ).toBe(true)
  })

  it('should filter by account owner', () => {
    const f = filters({ accountOwnerIds: ['owner2'] })
    expect(customerMatchesFilters(customer(), f, NOW)).toBe(false)
    expect(
      customerMatchesFilters(customer({ accountOwnerId: 'owner2' }), f, NOW),
    ).toBe(true)
    expect(
      customerMatchesFilters(customer({ accountOwnerId: null }), f, NOW),
    ).toBe(false)
  })

  it('should require every filter at once', () => {
    const f = filters({ statuses: ['INACTIVE'], productIds: ['prod1'] })
    expect(customerMatchesFilters(customer(), f, NOW)).toBe(false)
    expect(
      customerMatchesFilters(customer({ status: 'INACTIVE' }), f, NOW),
    ).toBe(true)
  })
})

describe('customerToCandidate', () => {
  it('should reach a person customer through its own contacts', () => {
    expect(customerToCandidate(customer({ sourceLeadId: 'l1' }))).toEqual({
      customerId: 'cu1',
      personId: 'p1',
      leadId: 'l1',
      name: 'Maria Souza',
      email: 'maria@acme.com',
      phone: '+55 11 99999-0000',
    })
  })

  it('should borrow the company contacts a person lacks', () => {
    const candidate = customerToCandidate(
      customer({
        person: { id: 'p1', name: 'Maria', emails: [], phones: [] },
        company: {
          id: 'c1',
          name: 'Acme',
          emails: ['contato@acme.com'],
          phones: ['11988887777'],
          people: [],
        },
      }),
    )
    expect(candidate).toMatchObject({
      personId: 'p1',
      email: 'contato@acme.com',
      phone: '11988887777',
    })
  })

  it('should reach a company customer through the company contacts', () => {
    const candidate = customerToCandidate(
      customer({
        person: null,
        company: {
          id: 'c1',
          name: 'Acme',
          emails: ['contato@acme.com'],
          phones: [],
          people: [
            { id: 'p9', name: 'Joana', emails: ['joana@acme.com'], phones: [] },
          ],
        },
      }),
    )
    expect(candidate).toMatchObject({
      personId: null,
      name: 'Acme',
      email: 'contato@acme.com',
    })
  })

  it('should fall back to the first reachable person of a company', () => {
    const candidate = customerToCandidate(
      customer({
        person: null,
        company: {
          id: 'c1',
          name: 'Acme',
          emails: [],
          phones: [],
          people: [
            { id: 'p8', name: 'Sem contato', emails: [], phones: [] },
            { id: 'p9', name: 'Joana', emails: ['joana@acme.com'], phones: [] },
          ],
        },
      }),
    )
    expect(candidate).toMatchObject({
      personId: 'p9',
      name: 'Joana',
      email: 'joana@acme.com',
    })
  })
})

describe('resolveCustomerCandidates', () => {
  it('should return the matching customers, oldest first', () => {
    const candidates = resolveCustomerCandidates(
      [
        customer({
          id: 'new',
          customerSince: new Date('2026-06-01T12:00:00.000Z'),
          person: { id: 'pn', name: 'Nova', emails: ['n@x.com'], phones: [] },
        }),
        customer({
          id: 'old',
          customerSince: new Date('2025-06-01T12:00:00.000Z'),
          person: { id: 'po', name: 'Antiga', emails: ['o@x.com'], phones: [] },
        }),
        customer({ id: 'skip', status: 'INACTIVE' }),
      ],
      filters({ statuses: ['ACTIVE'] }),
      NOW,
    )
    expect(candidates.map((c) => c.customerId)).toEqual(['old', 'new'])
  })

  it('should feed the audience dedupe and keep the customer id', () => {
    const fromCustomers = resolveCustomerCandidates(
      [customer()],
      filters(),
      NOW,
    )
    const { rows, counts } = buildCampaignAudience(
      [
        ...fromCustomers,
        // The same person arriving from "all people" is the same contact.
        {
          personId: 'p1',
          name: 'Maria Souza',
          email: 'maria@acme.com',
          phone: null,
        },
      ],
      NO_OPT_OUTS,
      { whatsappEnabled: true },
    )
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ customerId: 'cu1', personId: 'p1' })
    expect(counts.email.reachable).toBe(1)
    expect(counts.whatsapp.reachable).toBe(1)
  })

  it('should honor e-mail and WhatsApp opt-outs', () => {
    const { counts } = buildCampaignAudience(
      resolveCustomerCandidates([customer()], filters(), NOW),
      {
        emails: new Set(['maria@acme.com']),
        personIds: new Set(),
        waIds: new Set(['5511999990000']),
      },
      { whatsappEnabled: true },
    )
    expect(counts.email).toMatchObject({ reachable: 0, optedOut: 1 })
    expect(counts.whatsapp).toMatchObject({ reachable: 0, optedOut: 1 })
  })
})

describe('customerContractVariables', () => {
  it('should list the live products and the next due date', () => {
    const vars = customerContractVariables(
      [
        contract({
          name: 'Plano Pro',
          renewalDate: new Date('2027-02-10T15:00:00.000Z'),
        }),
        contract({
          name: 'Suporte',
          renewalDate: new Date('2027-01-05T15:00:00.000Z'),
        }),
        contract({ name: 'Antigo', status: 'EXPIRED' }),
      ],
      NOW,
    )
    expect(vars).toEqual({
      contractedProduct: 'Plano Pro, Suporte',
      contractDueDate: '05/01/2027',
    })
  })

  it('should fall back to the latest contract when none is live', () => {
    expect(
      customerContractVariables(
        [
          contract({ name: 'Antigo', status: 'EXPIRED' }),
          contract({ name: 'Mais novo', status: 'EXPIRED' }),
        ],
        NOW,
      ),
    ).toEqual({ contractedProduct: 'Mais novo', contractDueDate: '' })
  })

  it('should cap the product names', () => {
    const vars = customerContractVariables(
      ['A', 'B', 'C', 'D', 'E'].map((name) => contract({ name })),
      NOW,
    )
    expect(vars.contractedProduct).toBe('A, B, C e mais 2')
  })

  it('should be empty for a customer with no contracts', () => {
    expect(customerContractVariables([], NOW)).toEqual({
      contractedProduct: '',
      contractDueDate: '',
    })
  })

  it('should word the fallbacks', () => {
    expect(withVariableFallbacks({})).toEqual({
      contractedProduct: 'seu produto',
      contractDueDate: 'em breve',
    })
    expect(
      withVariableFallbacks({
        contractedProduct: 'Plano',
        contractDueDate: '01/01/2027',
      }),
    ).toEqual({ contractedProduct: 'Plano', contractDueDate: '01/01/2027' })
  })
})
