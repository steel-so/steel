import { describe, expect, it } from 'vitest'
import { seedCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { seedCrmProduct } from '@/src/__tests__/factories/crm-product.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { CrmLeadRepository } from '../crm-lead.repository'

describe('CrmLeadRepository', () => {
  describe('findOpenByContacts()', () => {
    it('should match an open lead by e-mail ignoring case', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const seeded = await seedCrmLead(workspace.id, user.id, {
        emails: ['Jane@Acme.com'],
      })

      const found = expectOk(
        await CrmLeadRepository.findOpenByContacts(workspace.id, {
          emails: ['jane@acme.com'],
          phones: [],
        }),
      )
      expect(found?.id).toBe(seeded.id)
    })

    it('should match by phone digits regardless of formatting', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const seeded = await seedCrmLead(workspace.id, user.id, {
        phones: ['(81) 99999-0000'],
      })

      const found = expectOk(
        await CrmLeadRepository.findOpenByContacts(workspace.id, {
          emails: [],
          phones: ['81999990000'],
        }),
      )
      expect(found?.id).toBe(seeded.id)
    })

    it('should ignore deleted and other-workspace leads', async () => {
      const [workspace, other, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])
      const emails = ['jane@acme.com']
      await seedCrmLead(workspace.id, user.id, {
        emails,
        deletedAt: new Date(),
      })
      await seedCrmLead(other.id, user.id, { emails })

      const found = expectOk(
        await CrmLeadRepository.findOpenByContacts(workspace.id, {
          emails,
          phones: [],
        }),
      )
      expect(found).toBeNull()
    })

    it('should match a closed lead so it is never captured twice', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const emails = ['jane@acme.com']
      const closed = await seedCrmLead(workspace.id, user.id, {
        emails,
        stage: 'WON',
      })

      const found = expectOk(
        await CrmLeadRepository.findOpenByContacts(workspace.id, {
          emails,
          phones: [],
        }),
      )
      expect(found?.id).toBe(closed.id)
    })

    it('should return null without contacts', async () => {
      const workspace = await seedWorkspace()
      const found = expectOk(
        await CrmLeadRepository.findOpenByContacts(workspace.id, {
          emails: [],
          phones: [],
        }),
      )
      expect(found).toBeNull()
    })
  })

  describe('listByWorkspace()', () => {
    it('should filter by stage when provided', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const qualified = await seedCrmLead(workspace.id, user.id, {
        stage: 'QUALIFIED',
      })
      await seedCrmLead(workspace.id, user.id, { stage: 'RECEIVED' })

      const list = expectOk(
        await CrmLeadRepository.listByWorkspace(workspace.id, {
          stage: 'QUALIFIED',
        }),
      )
      expect(list.map((l) => l.id)).toEqual([qualified.id])
    })

    it('should exclude soft-deleted leads', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const kept = await seedCrmLead(workspace.id, user.id)
      await seedCrmLead(workspace.id, user.id, { deletedAt: new Date() })

      const list = expectOk(
        await CrmLeadRepository.listByWorkspace(workspace.id),
      )
      expect(list.map((l) => l.id)).toEqual([kept.id])
    })

    it('should cut pages without skipping leads of the same position', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const seeded = await Promise.all(
        [1, 2, 3].map(() =>
          seedCrmLead(workspace.id, user.id, { position: 0 }),
        ),
      )

      const first = expectOk(
        await CrmLeadRepository.listByWorkspace(workspace.id, {
          page: { skip: 0, take: 2 },
        }),
      )
      const rest = expectOk(
        await CrmLeadRepository.listByWorkspace(workspace.id, {
          page: { skip: 2, take: 2 },
        }),
      )

      expect(first).toHaveLength(2)
      expect([...first, ...rest].map((l) => l.id).sort()).toEqual(
        seeded.map((l) => l.id).sort(),
      )
    })
  })

  describe('findById()', () => {
    it('should return RESOURCE_NOT_FOUND for another workspace', async () => {
      const [workspaceA, workspaceB, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])
      const seeded = await seedCrmLead(workspaceA.id, user.id)

      expectErr(
        await CrmLeadRepository.findById(seeded.id, workspaceB.id),
        'RESOURCE_NOT_FOUND',
      )
    })
  })

  describe('createContactAttempt() / listContactAttempts()', () => {
    it('should list attempts newest first', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const lead = await seedCrmLead(workspace.id, user.id)

      const first = expectOk(
        await CrmLeadRepository.createContactAttempt({
          leadId: lead.id,
          workspaceId: workspace.id,
          createdById: user.id,
          contactedWith: 'Maria',
          channel: 'PHONE',
          outcome: 'ATTEMPTED',
          occurredAt: new Date('2026-01-01'),
        }),
      )
      const second = expectOk(
        await CrmLeadRepository.createContactAttempt({
          leadId: lead.id,
          workspaceId: workspace.id,
          createdById: user.id,
          contactedWith: 'Maria',
          channel: 'WHATSAPP',
          outcome: 'REACHED',
          occurredAt: new Date('2026-01-02'),
        }),
      )

      const list = expectOk(
        await CrmLeadRepository.listContactAttempts(lead.id),
      )
      expect(list.map((a) => a.id)).toEqual([second.id, first.id])
    })
  })

  describe('setInterestProducts()', () => {
    it('should replace the previous set of interest products', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const lead = await seedCrmLead(workspace.id, user.id)
      const [productA, productB] = await Promise.all([
        seedCrmProduct(workspace.id, user.id),
        seedCrmProduct(workspace.id, user.id),
      ])

      expectOk(
        await CrmLeadRepository.setInterestProducts(lead.id, [productA.id]),
      )
      expectOk(
        await CrmLeadRepository.setInterestProducts(lead.id, [productB.id]),
      )

      const remaining = await prisma.crmLeadInterestProduct.findMany({
        where: { leadId: lead.id },
      })
      expect(remaining.map((r) => r.productId)).toEqual([productB.id])
    })
  })

  describe('upsertQualification() / findQualification()', () => {
    it('should create then update the single qualification record', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const lead = await seedCrmLead(workspace.id, user.id)

      await CrmLeadRepository.upsertQualification({
        leadId: lead.id,
        qualifiedById: user.id,
        decisionMakerName: 'Carlos',
        decisionMakerRole: 'CTO',
      })
      await CrmLeadRepository.upsertQualification({
        leadId: lead.id,
        qualifiedById: user.id,
        decisionMakerName: 'Carla',
        decisionMakerRole: 'CEO',
      })

      const found = expectOk(await CrmLeadRepository.findQualification(lead.id))
      expect(found?.decisionMakerName).toBe('Carla')
    })
  })

  describe('createProposalPresentation() / listProposalPresentations()', () => {
    it('should list only the given proposal document presentations', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const lead = await seedCrmLead(workspace.id, user.id)
      for (const documentId of ['doc-a', 'doc-b']) {
        await CrmLeadRepository.createProposalPresentation({
          leadId: lead.id,
          documentId,
          createdById: user.id,
          presentedAt: new Date(),
          format: 'ONLINE',
          amount: 1500,
          interestLevel: 'HIGH',
          interactionsCount: 3,
        })
      }

      const list = expectOk(
        await CrmLeadRepository.listProposalPresentations(lead.id, 'doc-a'),
      )
      expect(list.map((p) => p.documentId)).toEqual(['doc-a'])
      expect(list[0]?.proposalId).toBeNull()
    })
  })

  describe('reopen()', () => {
    it('should move a lost lead back, clear the loss and keep a snapshot', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const closedAt = new Date('2026-09-01T12:00:00.000Z')
      const retryAt = new Date('2026-12-01T12:00:00.000Z')
      const lead = await seedCrmLead(workspace.id, user.id, {
        stage: 'LOST',
        closeResult: 'LOST',
        closedAt,
        lostReason: 'Preço',
        lostNote: 'Achou caro',
        retryAt,
      })

      const reopened = expectOk(
        await CrmLeadRepository.reopen(lead.id, {
          workspaceId: workspace.id,
          toStage: 'IN_SERVICE',
          reason: 'Cliente pediu nova proposta',
          reopenedById: user.id,
        }),
      )

      expect(reopened.stage).toBe('IN_SERVICE')
      expect(reopened.closeResult).toBeNull()
      expect(reopened.closedAt).toBeNull()
      expect(reopened.lostReason).toBeNull()
      expect(reopened.lostNote).toBeNull()
      expect(reopened.retryAt).toBeNull()
      expect(reopened.updatedById).toBe(user.id)

      const history = expectOk(await CrmLeadRepository.listReopenings(lead.id))
      expect(history).toHaveLength(1)
      expect(history[0]).toMatchObject({
        toStage: 'IN_SERVICE',
        reason: 'Cliente pediu nova proposta',
        previousLostReason: 'Preço',
        previousLostNote: 'Achou caro',
        previousClosedAt: closedAt,
        previousRetryAt: retryAt,
        reopenedById: user.id,
      })
    })

    it('should clear the structured loss reason and keep its label in the history', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const lossResumeAt = new Date('2027-03-01T12:00:00.000Z')
      const lead = await seedCrmLead(workspace.id, user.id, {
        stage: 'LOST',
        closeResult: 'LOST',
        closedAt: new Date('2026-09-01T12:00:00.000Z'),
        lossReason: 'PROJECT_POSTPONED',
        lossDetail: 'Volta em março',
        lossResumeAt,
      })

      const reopened = expectOk(
        await CrmLeadRepository.reopen(lead.id, {
          workspaceId: workspace.id,
          toStage: 'IN_SERVICE',
          reason: 'Retomou',
          reopenedById: user.id,
        }),
      )

      expect(reopened.lossReason).toBeNull()
      expect(reopened.lossDetail).toBeNull()
      expect(reopened.lossResumeAt).toBeNull()

      const history = expectOk(await CrmLeadRepository.listReopenings(lead.id))
      expect(history[0]).toMatchObject({
        previousLostReason: 'Projeto adiado',
        previousLostNote: 'Volta em março',
        previousRetryAt: lossResumeAt,
      })
    })

    it('should refuse a lead that is not lost (won or already reopened)', async () => {
      const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
      const won = await seedCrmLead(workspace.id, user.id, {
        stage: 'WON',
        closeResult: 'WON',
      })

      expectErr(
        await CrmLeadRepository.reopen(won.id, {
          workspaceId: workspace.id,
          toStage: 'RECEIVED',
          reason: 'x',
          reopenedById: user.id,
        }),
        'CRM_LEAD_REOPEN_NOT_ALLOWED',
      )
      expect(
        expectOk(await CrmLeadRepository.listReopenings(won.id)),
      ).toHaveLength(0)
    })

    it('should not reopen a lead of another workspace', async () => {
      const [workspace, other, user] = await Promise.all([
        seedWorkspace(),
        seedWorkspace(),
        seedUser(),
      ])
      const lead = await seedCrmLead(other.id, user.id, {
        stage: 'LOST',
        closeResult: 'LOST',
      })

      expectErr(
        await CrmLeadRepository.reopen(lead.id, {
          workspaceId: workspace.id,
          toStage: 'RECEIVED',
          reason: 'x',
          reopenedById: user.id,
        }),
        'CRM_LEAD_REOPEN_NOT_ALLOWED',
      )
    })
  })
})

describe('CrmLeadRepository (lifecycle and failures)', () => {
  it('should update a lead and soft delete it', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const lead = await seedCrmLead(workspace.id, user.id)

    const updated = expectOk(
      await CrmLeadRepository.update(lead.id, {
        stage: 'QUALIFIED',
        score: 40,
        emails: ['novo@example.com'],
        updatedById: user.id,
      }),
    )
    expect(updated).toMatchObject({
      stage: 'QUALIFIED',
      score: 40,
      emails: ['novo@example.com'],
    })

    expectOk(await CrmLeadRepository.softDelete(lead.id))
    expectErr(
      await CrmLeadRepository.findById(lead.id, workspace.id),
      'RESOURCE_NOT_FOUND',
    )
  })

  it('should refuse to reorder a lead from another workspace', async () => {
    const [workspace, other, user] = await Promise.all([
      seedWorkspace(),
      seedWorkspace(),
      seedUser(),
    ])
    const foreign = await seedCrmLead(other.id, user.id, { position: 5 })

    expectErr(
      await CrmLeadRepository.reorder(workspace.id, [foreign.id]),
      'DATABASE_ERROR',
    )
    const stored = await prisma.crmLead.findUniqueOrThrow({
      where: { id: foreign.id },
    })
    expect(stored.position).toBe(5)
  })

  it('should keep the previous interest products when the replacement fails', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const lead = await seedCrmLead(workspace.id, user.id)
    const product = await seedCrmProduct(workspace.id, user.id)
    expectOk(await CrmLeadRepository.setInterestProducts(lead.id, [product.id]))

    expectErr(
      await CrmLeadRepository.setInterestProducts(lead.id, ['missing']),
      'DATABASE_ERROR',
    )
    expect(
      await prisma.crmLeadInterestProduct.count({ where: { leadId: lead.id } }),
    ).toBe(1)
  })
})

describe('CrmLeadRepository.findMatchingContactKeys()', () => {
  it('should return only the keys the workspace already has', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    await seedCrmLead(workspace.id, user.id, {
      emails: ['Jane@Acme.com'],
      phones: ['(81) 99999-0000'],
    })

    const found = expectOk(
      await CrmLeadRepository.findMatchingContactKeys(workspace.id, {
        emails: ['jane@acme.com', 'other@acme.com'],
        phones: ['81999990000', '81888880000'],
        domains: ['acme.com', 'nope.com'],
      }),
    )

    expect([...found.emails]).toEqual(['jane@acme.com'])
    expect([...found.phones]).toEqual(['81999990000'])
    expect([...found.domains]).toEqual(['acme.com'])
  })

  it('should ignore deleted and other-workspace leads', async () => {
    const [workspace, other, user] = await Promise.all([
      seedWorkspace(),
      seedWorkspace(),
      seedUser(),
    ])
    await seedCrmLead(workspace.id, user.id, {
      emails: ['gone@acme.com'],
      deletedAt: new Date(),
    })
    await seedCrmLead(other.id, user.id, { emails: ['jane@acme.com'] })

    const found = expectOk(
      await CrmLeadRepository.findMatchingContactKeys(workspace.id, {
        emails: ['gone@acme.com', 'jane@acme.com'],
        phones: [],
        domains: ['acme.com'],
      }),
    )

    expect(found.emails.size).toBe(0)
    expect(found.domains.size).toBe(0)
  })

  it('should return empty sets without keys', async () => {
    const workspace = await seedWorkspace()

    const found = expectOk(
      await CrmLeadRepository.findMatchingContactKeys(workspace.id, {
        emails: [],
        phones: [],
        domains: [],
      }),
    )

    expect(found.emails.size + found.phones.size + found.domains.size).toBe(0)
  })
})

describe('CrmLeadRepository positions', () => {
  it('should assign the next position within the workspace', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    await seedCrmLead(workspace.id, user.id)

    const result = await CrmLeadRepository.create({
      workspaceId: workspace.id,
      createdById: user.id,
      name: 'Second',
      score: 0,
    })

    const lead = expectOk(result)
    expect(lead.position).toBe(1)
  })

  it('should reorder leads of the workspace', async () => {
    const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
    const a = await seedCrmLead(workspace.id, user.id, { position: 0 })
    const b = await seedCrmLead(workspace.id, user.id, { position: 1 })

    expectOk(await CrmLeadRepository.reorder(workspace.id, [b.id, a.id]))

    const list = expectOk(await CrmLeadRepository.listByWorkspace(workspace.id))
    expect(list.map((l) => l.id)).toEqual([b.id, a.id])
  })
})
