import { beforeEach, describe, expect, it, vi } from 'vitest'
import { seedCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { seedCrmPerson } from '@/src/__tests__/factories/crm-person.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { emitLeadScoreChanged } from '@/src/lib/crm-workflow/emit-score'
import { prisma } from '@/src/lib/prisma'
import {
  type LeadSignalInput,
  CrmLeadSignalRepository as Repo,
} from '../crm-lead-signal.repository'

vi.mock('@/src/lib/crm-workflow/emit-score', () => ({
  emitLeadScoreChanged: vi.fn().mockResolvedValue(undefined),
}))

async function seedBase() {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  const lead = await seedCrmLead(workspace.id, user.id)
  return { workspace, user, lead }
}

function signal(
  workspaceId: string,
  leadId: string,
  overrides?: Partial<LeadSignalInput>,
): LeadSignalInput {
  return {
    workspaceId,
    leadId,
    kind: 'lead_replied',
    eventKey: 'evt-1',
    source: 'whatsapp',
    excerpt: 'oi',
    ruleId: 'rule-1',
    points: 10,
    interaction: true,
    ...overrides,
  }
}

beforeEach(() => {
  vi.mocked(emitLeadScoreChanged).mockClear()
})

describe('CrmLeadSignalRepository', () => {
  describe('findOpenLeadIds()', () => {
    it('should match open leads by person, e-mail or the last 8 phone digits', async () => {
      const { workspace, user } = await seedBase()
      const person = await seedCrmPerson(workspace.id, user.id)
      const byPerson = await prisma.crmLead.create({
        data: {
          name: 'P',
          workspaceId: workspace.id,
          createdById: user.id,
          convertedPersonId: person.id,
        },
      })
      const byEmail = await seedCrmLead(workspace.id, user.id, {
        emails: [' Ana@Example.com '],
      })
      const byPhone = await seedCrmLead(workspace.id, user.id, {
        phones: ['+55 (11) 99999-1234'],
      })
      await seedCrmLead(workspace.id, user.id, {
        emails: ['ana@example.com'],
        stage: 'WON',
      })
      await seedCrmLead(workspace.id, user.id, {
        emails: ['ana@example.com'],
        deletedAt: new Date(),
      })
      const other = await seedWorkspace()
      await seedCrmLead(other.id, user.id, { emails: ['ana@example.com'] })

      expect(
        expectOk(
          await Repo.findOpenLeadIds(workspace.id, { personId: person.id }),
        ),
      ).toEqual([byPerson.id])
      expect(
        expectOk(
          await Repo.findOpenLeadIds(workspace.id, {
            email: 'ANA@example.com',
          }),
        ),
      ).toEqual([byEmail.id])
      expect(
        expectOk(
          await Repo.findOpenLeadIds(workspace.id, { phone: '5511999991234' }),
        ),
      ).toEqual([byPhone.id])
      expect(
        expectOk(await Repo.findOpenLeadIds(workspace.id, { phone: '1234' })),
      ).toEqual([])
      expect(expectOk(await Repo.findOpenLeadIds(workspace.id, {}))).toEqual([])
    })
  })

  describe('record()', () => {
    it('should file a signal once, book points and reclassify the lead', async () => {
      const { workspace, lead } = await seedBase()

      const first = expectOk(await Repo.record(signal(workspace.id, lead.id)))
      expect(first.recorded).toBe(true)
      const automatic = expectOk(await Repo.automaticTemperature(lead.id))
      expect(first.temperature).toBe(automatic)

      const row = await prisma.crmLead.findUniqueOrThrow({
        where: { id: lead.id },
      })
      expect(row.score).toBe(10)
      expect(row.temperature).toBe(automatic)
      expect(row.lastInteractionAt).not.toBeNull()
      expect(await prisma.crmLeadScoreEvent.count()).toBe(1)
      expect(emitLeadScoreChanged).toHaveBeenCalledWith(
        expect.objectContaining({
          leadId: lead.id,
          previousScore: 0,
          newScore: 10,
          reason: 'lead_replied',
          eventKey: 'lead_replied:evt-1',
        }),
      )

      const again = expectOk(await Repo.record(signal(workspace.id, lead.id)))
      expect(again).toEqual({ recorded: false, temperature: null })
      expect(
        (await prisma.crmLead.findUniqueOrThrow({ where: { id: lead.id } }))
          .score,
      ).toBe(10)
      expect(emitLeadScoreChanged).toHaveBeenCalledTimes(1)
    })

    it('should keep manual score and temperature but still store the signal', async () => {
      const { workspace, lead } = await seedBase()
      await prisma.crmLead.update({
        where: { id: lead.id },
        data: { scoreManual: true, temperatureManual: true, score: 50 },
      })

      const outcome = expectOk(await Repo.record(signal(workspace.id, lead.id)))
      expect(outcome).toEqual({ recorded: true, temperature: null })
      const row = await prisma.crmLead.findUniqueOrThrow({
        where: { id: lead.id },
      })
      expect(row).toMatchObject({ score: 50, temperature: 'COLD' })
      expect(await prisma.crmLeadSignal.count()).toBe(1)
      expect(await prisma.crmLeadScoreEvent.count()).toBe(1)
      expect(emitLeadScoreChanged).not.toHaveBeenCalled()
    })

    it('should skip points and the interaction clock for an idle mark', async () => {
      const { workspace, lead } = await seedBase()

      const outcome = expectOk(
        await Repo.record(
          signal(workspace.id, lead.id, {
            kind: 'no_interaction',
            points: 0,
            interaction: false,
          }),
        ),
      )
      expect(outcome.recorded).toBe(true)
      const row = await prisma.crmLead.findUniqueOrThrow({
        where: { id: lead.id },
      })
      expect(row.lastInteractionAt).toBeNull()
      expect(row.score).toBe(0)
      expect(await prisma.crmLeadScoreEvent.count()).toBe(0)
      expect(emitLeadScoreChanged).not.toHaveBeenCalled()
    })

    it('should never let the score go below zero', async () => {
      const { workspace, lead } = await seedBase()
      expectOk(
        await Repo.record(
          signal(workspace.id, lead.id, {
            kind: 'commercial_refusal',
            points: -20,
          }),
        ),
      )
      expect(
        (await prisma.crmLead.findUniqueOrThrow({ where: { id: lead.id } }))
          .score,
      ).toBe(0)
    })

    it('should return a db error when the lead does not exist', async () => {
      const { workspace } = await seedBase()
      const result = await Repo.record(signal(workspace.id, 'missing'))
      expect(result.ok).toBe(false)
    })
  })

  describe('listByLead()', () => {
    it('should list the signals of a lead newest first up to the limit', async () => {
      const { workspace, lead } = await seedBase()
      expectOk(
        await Repo.record(signal(workspace.id, lead.id, { eventKey: 'a' })),
      )
      expectOk(
        await Repo.record(signal(workspace.id, lead.id, { eventKey: 'b' })),
      )

      const rows = expectOk(await Repo.listByLead(lead.id))
      expect(rows.map((r) => r.eventKey)).toEqual(['b', 'a'])
      expect(expectOk(await Repo.listByLead(lead.id, 1))).toHaveLength(1)
    })
  })

  describe('listIdleLeads()', () => {
    it('should list open leads idle since the cutoff that were not marked already', async () => {
      const { workspace, user } = await seedBase()
      const before = new Date('2026-06-01T00:00:00.000Z')
      const idle = await seedCrmLead(workspace.id, user.id)
      await prisma.crmLead.update({
        where: { id: idle.id },
        data: { createdAt: new Date('2026-01-01T00:00:00.000Z') },
      })
      const marked = await seedCrmLead(workspace.id, user.id)
      await prisma.crmLead.update({
        where: { id: marked.id },
        data: { createdAt: new Date('2026-01-02T00:00:00.000Z') },
      })
      await prisma.crmLeadSignal.create({
        data: {
          workspaceId: workspace.id,
          leadId: marked.id,
          kind: 'no_interaction',
          eventKey: 'idle',
          source: 'system',
          createdAt: new Date('2026-06-02T00:00:00.000Z'),
        },
      })
      const recent = await seedCrmLead(workspace.id, user.id)
      await prisma.crmLead.update({
        where: { id: recent.id },
        data: {
          createdAt: new Date('2026-01-03T00:00:00.000Z'),
          lastInteractionAt: new Date('2026-07-01T00:00:00.000Z'),
        },
      })
      const closed = await seedCrmLead(workspace.id, user.id, { stage: 'LOST' })
      await prisma.crmLead.update({
        where: { id: closed.id },
        data: { createdAt: new Date('2026-01-04T00:00:00.000Z') },
      })

      const rows = expectOk(await Repo.listIdleLeads(before, 10))
      expect(rows).toEqual([{ id: idle.id, workspaceId: workspace.id }])
      expect(expectOk(await Repo.listIdleLeads(before, 0))).toEqual([])
    })
  })
})
