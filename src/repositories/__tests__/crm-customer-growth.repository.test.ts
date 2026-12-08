import { describe, expect, it } from 'vitest'
import { seedCrmCompany } from '@/src/__tests__/factories/crm-company.factory'
import { seedCrmPerson } from '@/src/__tests__/factories/crm-person.factory'
import {
  seedCrmPipeline,
  seedCrmPipelineStage,
} from '@/src/__tests__/factories/crm-pipeline.factory'
import { seedCrmProduct } from '@/src/__tests__/factories/crm-product.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmCustomerGrowthRepository as Repo } from '../crm-customer-growth.repository'

async function seedBase() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  const pipeline = await seedCrmPipeline(workspace.id, user.id)
  const open = await seedCrmPipelineStage(pipeline.id, { category: 'OPEN' })
  const won = await seedCrmPipelineStage(pipeline.id, { category: 'WON' })
  const person = await seedCrmPerson(workspace.id, user.id)
  const customer = await prisma.crmCustomer.create({
    data: { workspaceId: workspace.id, personId: person.id },
  })
  return { workspace, user, pipeline, open, won, person, customer }
}

type Base = Awaited<ReturnType<typeof seedBase>>

function deal(
  base: Base,
  stageId: string,
  extra: Record<string, unknown> = {},
) {
  return prisma.crmOpportunity.create({
    data: {
      name: 'Deal',
      workspaceId: base.workspace.id,
      createdById: base.user.id,
      pipelineId: base.pipeline.id,
      stageId,
      ...extra,
    },
  })
}

function contract(
  base: Base,
  productId: string | null,
  extra: Record<string, unknown> = {},
) {
  return prisma.crmCustomerContract.create({
    data: {
      workspaceId: base.workspace.id,
      customerId: base.customer.id,
      productId,
      name: 'Contrato',
      value: 100,
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      ...extra,
    },
  })
}

describe('CrmCustomerGrowthRepository', () => {
  describe('listOpportunities()', () => {
    it('should list live deals of the customer newest first with relations', async () => {
      const base = await seedBase()
      const older = await deal(base, base.open.id, {
        customerId: base.customer.id,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        ownerId: base.user.id,
      })
      const newer = await deal(base, base.open.id, {
        customerId: base.customer.id,
      })
      await deal(base, base.open.id, {
        customerId: base.customer.id,
        deletedAt: new Date(),
      })
      await deal(base, base.open.id)

      const rows = expectOk(
        await Repo.listOpportunities(base.workspace.id, base.customer.id),
      )
      expect(rows.map((r) => r.id)).toEqual([newer.id, older.id])
      expect(rows[1]?.owner?.id).toBe(base.user.id)
      expect(rows[0]?.stage.category).toBe('OPEN')
    })
  })

  describe('findOpenByCustomerKindProduct()', () => {
    it('should find an open deal of the same kind and product', async () => {
      const base = await seedBase()
      const product = await seedCrmProduct(base.workspace.id, base.user.id)
      const target = await deal(base, base.open.id, {
        customerId: base.customer.id,
        kind: 'UPSELL',
        productId: product.id,
      })
      await deal(base, base.won.id, {
        customerId: base.customer.id,
        kind: 'CROSS_SELL',
        productId: product.id,
      })

      expect(
        expectOk(
          await Repo.findOpenByCustomerKindProduct(
            base.workspace.id,
            base.customer.id,
            'UPSELL',
            product.id,
          ),
        ),
      ).toEqual({ id: target.id })
      expect(
        expectOk(
          await Repo.findOpenByCustomerKindProduct(
            base.workspace.id,
            base.customer.id,
            'CROSS_SELL',
            product.id,
          ),
        ),
      ).toBeNull()
    })
  })

  describe('listNegotiatingProductIds()', () => {
    it('should collect primary and line item products of open deals linked to the customer', async () => {
      const base = await seedBase()
      const company = await seedCrmCompany(base.workspace.id, base.user.id)
      const [p1, p2, p3, p4, p5] = await Promise.all(
        [1, 2, 3, 4, 5].map(() =>
          seedCrmProduct(base.workspace.id, base.user.id),
        ),
      )
      await deal(base, base.open.id, {
        customerId: base.customer.id,
        productId: p1?.id,
      })
      const byCompany = await deal(base, base.open.id, {
        companyId: company.id,
      })
      await prisma.crmOpportunityLineItem.create({
        data: { opportunityId: byCompany.id, name: 'L', productId: p2?.id },
      })
      await prisma.crmOpportunityLineItem.create({
        data: { opportunityId: byCompany.id, name: 'Sem produto' },
      })
      await deal(base, base.open.id, {
        pointOfContactId: base.person.id,
        productId: p3?.id,
      })
      await deal(base, base.won.id, {
        customerId: base.customer.id,
        productId: p4?.id,
      })
      await deal(base, base.open.id, { productId: p5?.id })

      const full = expectOk(
        await Repo.listNegotiatingProductIds(base.workspace.id, {
          id: base.customer.id,
          companyId: company.id,
          personId: base.person.id,
        }),
      )
      expect([...full].sort()).toEqual([p1?.id, p2?.id, p3?.id].sort())

      const onlyCustomer = expectOk(
        await Repo.listNegotiatingProductIds(base.workspace.id, {
          id: base.customer.id,
          companyId: null,
          personId: null,
        }),
      )
      expect([...onlyCustomer]).toEqual([p1?.id])
    })
  })

  describe('listHoldings() / listPurchasePairs()', () => {
    it('should list active contracts with a product', async () => {
      const base = await seedBase()
      const product = await seedCrmProduct(base.workspace.id, base.user.id)
      await contract(base, product.id, {
        endDate: new Date('2027-01-01T00:00:00.000Z'),
      })
      await contract(base, product.id, { status: 'CANCELED' })
      await contract(base, null)

      const holdings = expectOk(
        await Repo.listHoldings(base.workspace.id, base.customer.id),
      )
      expect(holdings).toEqual([
        {
          productId: product.id,
          startDate: new Date('2026-01-01T00:00:00.000Z'),
          endDate: new Date('2027-01-01T00:00:00.000Z'),
        },
      ])
    })

    it('should list distinct purchase pairs ignoring canceled contracts', async () => {
      const base = await seedBase()
      const p1 = await seedCrmProduct(base.workspace.id, base.user.id)
      const p2 = await seedCrmProduct(base.workspace.id, base.user.id)
      await contract(base, p1.id)
      await contract(base, p1.id, { status: 'EXPIRED' })
      await contract(base, p2.id, { status: 'CANCELED' })
      await contract(base, null)

      expect(expectOk(await Repo.listPurchasePairs(base.workspace.id))).toEqual(
        [{ customerId: base.customer.id, productId: p1.id }],
      )
    })
  })

  describe('listPriceEntries()', () => {
    it('should list price list items oldest list first', async () => {
      const base = await seedBase()
      const product = await seedCrmProduct(base.workspace.id, base.user.id)
      const older = await prisma.crmPriceList.create({
        data: {
          workspaceId: base.workspace.id,
          name: 'Antiga',
          createdById: base.user.id,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          validFrom: new Date('2026-01-01T00:00:00.000Z'),
        },
      })
      const newer = await prisma.crmPriceList.create({
        data: {
          workspaceId: base.workspace.id,
          name: 'Nova',
          currency: 'USD',
          active: false,
          createdById: base.user.id,
        },
      })
      const deleted = await prisma.crmPriceList.create({
        data: {
          workspaceId: base.workspace.id,
          name: 'Apagada',
          createdById: base.user.id,
          deletedAt: new Date(),
        },
      })
      for (const list of [newer, older, deleted]) {
        await prisma.crmPriceListItem.create({
          data: { priceListId: list.id, productId: product.id, price: 10 },
        })
      }

      expect(
        expectOk(await Repo.listPriceEntries(base.workspace.id, [])),
      ).toEqual([])
      const entries = expectOk(
        await Repo.listPriceEntries(base.workspace.id, [product.id]),
      )
      expect(entries.map((e) => e.priceListId)).toEqual([older.id, newer.id])
      expect(entries[0]).toMatchObject({
        productId: product.id,
        price: 10,
        currency: 'BRL',
        listActive: true,
        listValidFrom: new Date('2026-01-01T00:00:00.000Z'),
      })
      expect(entries[1]).toMatchObject({ currency: 'USD', listActive: false })
    })
  })

  describe('renewals', () => {
    it('should list contracts with a renewal or end date and their renewal deals', async () => {
      const base = await seedBase()
      const withRenewal = await contract(base, null, {
        renewalDate: new Date('2026-12-01T00:00:00.000Z'),
      })
      const withEnd = await contract(base, null, {
        endDate: new Date('2026-12-01T00:00:00.000Z'),
      })
      await contract(base, null)
      await contract(base, null, {
        status: 'CANCELED',
        endDate: new Date('2026-12-01T00:00:00.000Z'),
      })
      await deal(base, base.open.id, {
        kind: 'RENEWAL',
        renewalContractId: withRenewal.id,
        renewalTermEnd: new Date('2027-12-01T00:00:00.000Z'),
      })

      const rows = expectOk(
        await Repo.listRenewalContracts(base.workspace.id, ['ACTIVE']),
      )
      expect(rows.map((r) => r.id).sort()).toEqual(
        [withRenewal.id, withEnd.id].sort(),
      )
      const renewal = rows.find((r) => r.id === withRenewal.id)
      expect(renewal?.renewalOpportunities).toHaveLength(1)
      expect(renewal?.customer.person?.name).toBeDefined()
    })

    it('should list renewals resolved since a date', async () => {
      const base = await seedBase()
      await contract(base, null, {
        value: 300,
        renewalStatus: 'RENEWED',
        renewalResolvedAt: new Date('2026-06-01T00:00:00.000Z'),
      })
      await contract(base, null, {
        renewalStatus: 'CHURNED',
        renewalResolvedAt: new Date('2025-01-01T00:00:00.000Z'),
      })
      await contract(base, null, { renewalStatus: 'PENDING' })

      expect(
        expectOk(
          await Repo.listResolvedRenewals(
            base.workspace.id,
            new Date('2026-01-01T00:00:00.000Z'),
          ),
        ),
      ).toEqual([{ value: 300, renewalStatus: 'RENEWED' }])
    })

    it('should find the renewal deal of a contract term', async () => {
      const base = await seedBase()
      const c = await contract(base, null)
      const termEnd = new Date('2027-01-01T00:00:00.000Z')
      const renewal = await deal(base, base.open.id, {
        kind: 'RENEWAL',
        renewalContractId: c.id,
        renewalTermEnd: termEnd,
      })

      expect(
        expectOk(await Repo.findRenewalOpportunity(c.id, termEnd)),
      ).toEqual({ id: renewal.id })
      expect(
        expectOk(
          await Repo.findRenewalOpportunity(
            c.id,
            new Date('2030-01-01T00:00:00.000Z'),
          ),
        ),
      ).toBeNull()
    })
  })
})
