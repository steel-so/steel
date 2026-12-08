import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden, notFound } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-product.repository')
vi.mock('@/src/repositories/crm-product-relation.repository')
vi.mock('../authz', () => ({ assertModuleMember: vi.fn() }))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))

import { auditMutation } from '@/lib/axiom/audit'
import { CrmProductRepository } from '@/src/repositories/crm-product.repository'
import { CrmProductRelationRepository as Repo } from '@/src/repositories/crm-product-relation.repository'
import { assertModuleMember } from '../authz'
import { CrmProductRelationService as Service } from '../crm-product-relation.service'

const date = new Date('2026-01-02T03:04:05.000Z')
const row = {
  id: 'r1',
  productId: 'p1',
  relatedProductId: 'p2',
  relatedProduct: { name: 'Plano B' },
  relation: 'UPSELL',
  minContractAgeDays: null,
  note: null,
  createdAt: date,
  updatedAt: date,
} as never

const dbErr = () => err(databaseError('x'))

describe('CrmProductRelationService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(assertModuleMember).mockResolvedValue(ok({} as never))
    vi.mocked(CrmProductRepository.findById).mockResolvedValue(ok({} as never))
  })

  describe('list', () => {
    it('rejects unauthorized actors', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await Service.list('u', 'w', 'p1'), 'FORBIDDEN')
    })

    it('propagates a missing product', async () => {
      vi.mocked(CrmProductRepository.findById).mockResolvedValue(
        err(notFound('CrmProduct')),
      )
      expectErr(await Service.list('u', 'w', 'p1'))
    })

    it('propagates a repository error', async () => {
      vi.mocked(Repo.listByProduct).mockResolvedValue(dbErr())
      expectErr(await Service.list('u', 'w', 'p1'), 'DATABASE_ERROR')
    })

    it('maps the rows to DTOs', async () => {
      vi.mocked(Repo.listByProduct).mockResolvedValue(ok([row]))
      const list = expectOk(await Service.list('u', 'w', 'p1'))
      expect(list[0]).toMatchObject({ id: 'r1', relatedProductName: 'Plano B' })
    })
  })

  describe('create', () => {
    const base = { relatedProductId: 'p2', relation: 'UPSELL' }
    const dto = base as never

    it('rejects unauthorized actors', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await Service.create('u', 'w', 'p1', dto), 'FORBIDDEN')
    })

    it('rejects a self relation', async () => {
      expectErr(
        await Service.create('u', 'w', 'p1', {
          relatedProductId: 'p1',
          relation: 'UPSELL',
        } as never),
        'VALIDATION_ERROR',
      )
    })

    it('propagates a missing product or related product', async () => {
      vi.mocked(CrmProductRepository.findById).mockResolvedValueOnce(
        err(notFound('CrmProduct')),
      )
      expectErr(await Service.create('u', 'w', 'p1', dto))
      vi.mocked(CrmProductRepository.findById)
        .mockResolvedValueOnce(ok({} as never))
        .mockResolvedValueOnce(err(notFound('CrmProduct')))
      expectErr(await Service.create('u', 'w', 'p1', dto))
    })

    it('audits a failed create', async () => {
      vi.mocked(Repo.create).mockResolvedValue(dbErr())
      expectErr(await Service.create('u', 'w', 'p1', dto), 'DATABASE_ERROR')
      expect(auditMutation).toHaveBeenCalledWith(
        expect.objectContaining({
          outcome: 'failure',
          reason: 'DATABASE_ERROR',
        }),
      )
    })

    it('creates with null defaults', async () => {
      vi.mocked(Repo.create).mockResolvedValue(ok(row))
      expect(expectOk(await Service.create('u', 'w', 'p1', dto)).id).toBe('r1')
      expect(Repo.create).toHaveBeenCalledWith({
        workspaceId: 'w',
        productId: 'p1',
        relatedProductId: 'p2',
        relation: 'UPSELL',
        minContractAgeDays: null,
        note: null,
        createdById: 'u',
      })
    })

    it('passes the optional fields through', async () => {
      vi.mocked(Repo.create).mockResolvedValue(ok(row))
      await Service.create('u', 'w', 'p1', {
        ...base,
        minContractAgeDays: 30,
        note: 'n',
      } as never)
      expect(Repo.create).toHaveBeenCalledWith(
        expect.objectContaining({ minContractAgeDays: 30, note: 'n' }),
      )
    })
  })

  describe('update', () => {
    it('rejects unauthorized actors', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await Service.update('u', 'w', 'p1', 'r1', {}), 'FORBIDDEN')
    })

    it('propagates lookup and update errors', async () => {
      vi.mocked(Repo.findById).mockResolvedValueOnce(dbErr())
      expectErr(await Service.update('u', 'w', 'p1', 'r1', {}))
      vi.mocked(Repo.findById).mockResolvedValue(ok(row))
      vi.mocked(Repo.update).mockResolvedValue(dbErr())
      expectErr(
        await Service.update('u', 'w', 'p1', 'r1', {}),
        'DATABASE_ERROR',
      )
    })

    it('updates and audits the changed fields', async () => {
      vi.mocked(Repo.findById).mockResolvedValue(ok(row))
      vi.mocked(Repo.update).mockResolvedValue(ok(row))
      expectOk(
        await Service.update('u', 'w', 'p1', 'r1', { note: 'x' } as never),
      )
      expect(Repo.findById).toHaveBeenCalledWith('r1', 'w', 'p1')
      expect(auditMutation).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'update',
          meta: { workspaceId: 'w', productId: 'p1', fields: ['note'] },
        }),
      )
    })
  })

  describe('remove', () => {
    it('rejects unauthorized actors', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await Service.remove('u', 'w', 'p1', 'r1'), 'FORBIDDEN')
    })

    it('propagates lookup and removal errors', async () => {
      vi.mocked(Repo.findById).mockResolvedValueOnce(dbErr())
      expectErr(await Service.remove('u', 'w', 'p1', 'r1'))
      vi.mocked(Repo.findById).mockResolvedValue(ok(row))
      vi.mocked(Repo.remove).mockResolvedValue(dbErr())
      expectErr(await Service.remove('u', 'w', 'p1', 'r1'), 'DATABASE_ERROR')
    })

    it('removes and audits', async () => {
      vi.mocked(Repo.findById).mockResolvedValue(ok(row))
      vi.mocked(Repo.remove).mockResolvedValue(ok(undefined))
      expectOk(await Service.remove('u', 'w', 'p1', 'r1'))
      expect(Repo.remove).toHaveBeenCalledWith('r1')
      expect(auditMutation).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'delete', targetId: 'r1' }),
      )
    })
  })
})
