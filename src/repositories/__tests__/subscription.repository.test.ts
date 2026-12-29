import { describe, expect, it } from 'vitest'
import { seedSubscription } from '@/src/__tests__/factories/subscription.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { SubscriptionRepository } from '@/src/repositories/subscription.repository'

describe('SubscriptionRepository', () => {
  describe('create()', () => {
    it('should return DATABASE_ERROR on duplicate billId', async () => {
      const ws = await seedWorkspace()
      await seedSubscription({ workspaceId: ws.id, billId: 'bill_dup' })

      const result = await SubscriptionRepository.create({
        billId: 'bill_dup',
        plan: 'PRO',
        status: 'PENDING',
        amount: 100,
        seats: 1,
        interval: 'MONTHLY',
        paymentUrl: 'https://pay/c/x',
        workspaceId: ws.id,
      })

      expectErr(result, 'DATABASE_ERROR')
    })
  })

  describe('findActiveByWorkspaceId()', () => {
    it('should return the most recent PAID subscription', async () => {
      const ws = await seedWorkspace()
      // Explicit, distinct timestamps: two rows created back to back can share
      // the same createdAt and the "most recent" would be a coin flip.
      await seedSubscription({
        workspaceId: ws.id,
        billId: 'bill_old',
        status: 'PAID',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      })
      const newer = await seedSubscription({
        workspaceId: ws.id,
        billId: 'bill_new',
        status: 'PAID',
        createdAt: new Date('2026-02-01T00:00:00.000Z'),
      })

      const result = await SubscriptionRepository.findActiveByWorkspaceId(ws.id)

      const sub = expectOk(result)
      expect(sub?.id).toBe(newer.id)
    })

    it('should return null when no PAID subscription exists', async () => {
      const ws = await seedWorkspace()
      await seedSubscription({
        workspaceId: ws.id,
        billId: 'bill_pend',
        status: 'PENDING',
      })

      const result = await SubscriptionRepository.findActiveByWorkspaceId(ws.id)

      const sub = expectOk(result)
      expect(sub).toBeNull()
    })
  })

  describe('activateWithPlan()', () => {
    it('should mark subscription PAID and update workspace activePlan atomically', async () => {
      const ws = await seedWorkspace({ activePlan: 'FREE' })
      await seedSubscription({
        workspaceId: ws.id,
        billId: 'bill_activate',
        plan: 'PRO',
        status: 'PENDING',
      })

      const result = await SubscriptionRepository.activateWithPlan(
        'bill_activate',
        'PRO',
      )

      const sub = expectOk(result)
      expect(sub.status).toBe('PAID')

      const refreshedWs = await prisma.workspace.findUnique({
        where: { id: ws.id },
      })
      expect(refreshedWs?.activePlan).toBe('PRO')
    })

    it('should rollback when billId does not exist', async () => {
      const ws = await seedWorkspace({ activePlan: 'FREE' })

      const result = await SubscriptionRepository.activateWithPlan(
        'bill_missing',
        'ENTERPRISE',
      )

      expectErr(result, 'DATABASE_ERROR')

      const refreshedWs = await prisma.workspace.findUnique({
        where: { id: ws.id },
      })
      expect(refreshedWs?.activePlan).toBe('FREE')
    })
  })

  describe('deactivateByBillId', () => {
    it('should set the status and revert workspace activePlan to FREE atomically', async () => {
      const ws = await seedWorkspace({ activePlan: 'PRO' })
      await seedSubscription({
        workspaceId: ws.id,
        billId: 'bill_deactivate',
        plan: 'PRO',
        status: 'PAID',
      })

      const sub = expectOk(
        await SubscriptionRepository.deactivateByBillId(
          'bill_deactivate',
          'CANCELLED',
        ),
      )
      expect(sub.status).toBe('CANCELLED')

      const refreshedWs = await prisma.workspace.findUnique({
        where: { id: ws.id },
      })
      expect(refreshedWs?.activePlan).toBe('FREE')
    })

    it('shoudl rollback when billId does not exist', async () => {
      const ws = await seedWorkspace({ activePlan: 'PRO' })

      expectErr(
        await SubscriptionRepository.deactivateByBillId(
          'bill_missing_deactivate',
          'EXPIRED',
        ),
        'DATABASE_ERROR',
      )

      const refreshedWs = await prisma.workspace.findUnique({
        where: { id: ws.id },
      })
      expect(refreshedWs?.activePlan).toBe('PRO')
    })
  })
})

describe('SubscriptionRepository.listCancellableByWorkspaceId()', () => {
  it('should return only PAID and PENDING subscriptions of the workspace', async () => {
    const ws = await seedWorkspace()
    const other = await seedWorkspace()
    await seedSubscription({
      workspaceId: ws.id,
      billId: 'bill_paid',
      status: 'PAID',
    })
    await seedSubscription({
      workspaceId: ws.id,
      billId: 'bill_pending',
      status: 'PENDING',
    })
    await seedSubscription({
      workspaceId: ws.id,
      billId: 'bill_cancelled',
      status: 'CANCELLED',
    })
    await seedSubscription({
      workspaceId: ws.id,
      billId: 'bill_expired',
      status: 'EXPIRED',
    })
    await seedSubscription({
      workspaceId: other.id,
      billId: 'bill_other',
      status: 'PAID',
    })

    const found = expectOk(
      await SubscriptionRepository.listCancellableByWorkspaceId(ws.id),
    )

    expect(found.map((s) => s.billId).sort()).toEqual([
      'bill_paid',
      'bill_pending',
    ])
  })
})
