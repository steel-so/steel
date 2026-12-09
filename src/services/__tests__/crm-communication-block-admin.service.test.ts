import type { Role } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmCommunicationBlock } from '@/src/__tests__/factories/crm-communication-block.factory'
import { createFakeMembership } from '@/src/__tests__/factories/membership.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-activity.repository')
vi.mock('@/src/repositories/membership.repository')
vi.mock('@/lib/axiom/audit')
vi.mock('../crm-communication-block.service', () => ({
  CrmCommunicationBlockService: {
    invalidate: vi.fn(async () => undefined),
    isBlocked: vi.fn(),
    filterBlocked: vi.fn(),
  },
}))

import { auditMutation } from '@/lib/axiom/audit'
import {
  emitCommunicationBlockEvent,
  onCommunicationBlockEvent,
} from '@/src/lib/crm-communication-block/events'
import { CrmCommunicationBlockRepository } from '@/src/repositories/crm-communication-block.repository'
import { MembershipRepository } from '@/src/repositories/membership.repository'
import { WorkspaceModuleAccessRepository } from '@/src/repositories/workspace-module-access.repository'
import { CrmCommunicationBlockService } from '../crm-communication-block.service'
import { CrmCommunicationBlockAdminService } from '../crm-communication-block-admin.service'

const repo = vi.mocked(CrmCommunicationBlockRepository)
const guard = vi.mocked(CrmCommunicationBlockService)
const audit = vi.mocked(auditMutation)

function asRole(role: Role) {
  vi.mocked(MembershipRepository).findByUserAndWorkspace.mockResolvedValue(
    ok(createFakeMembership({ role })),
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(WorkspaceModuleAccessRepository).isEnabled.mockResolvedValue(
    ok(true),
  )
  repo.closeExpired.mockResolvedValue(ok(0))
  repo.findActiveByTargets.mockResolvedValue(ok([]))
})

const input = {
  kind: 'EMAIL' as const,
  value: ' Fulano@Empresa.COM ',
  channelScope: 'ALL' as const,
  reason: 'LEGAL_REQUEST' as const,
  note: 'Ofício 12',
}

describe('create', () => {
  it('stores the normalized value, audits and invalidates the cache', async () => {
    asRole('ADMIN')
    repo.create.mockResolvedValue(
      ok(createFakeCrmCommunicationBlock({ value: 'fulano@empresa.com' })),
    )
    const events: string[] = []
    const off = onCommunicationBlockEvent((event) => {
      events.push(event.action)
    })

    const dto = expectOk(
      await CrmCommunicationBlockAdminService.create('u1', 'ws1', input),
    )
    off()

    expect(dto.value).toBe('fulano@empresa.com')
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws1',
        kind: 'EMAIL',
        value: 'fulano@empresa.com',
        reason: 'LEGAL_REQUEST',
        source: 'USER',
        createdById: 'u1',
      }),
    )
    expect(guard.invalidate).toHaveBeenCalledWith('ws1')
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'crm_communication_block',
        action: 'create',
        actorId: 'u1',
      }),
    )
    expect(events).toEqual(['blocked'])
  })

  it('normalizes a phone to digits with the country code', async () => {
    asRole('OWNER')
    repo.create.mockResolvedValue(ok(createFakeCrmCommunicationBlock()))
    expectOk(
      await CrmCommunicationBlockAdminService.create('u1', 'ws1', {
        ...input,
        kind: 'PHONE',
        value: '(11) 99999-0000',
      }),
    )
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'PHONE', value: '5511999990000' }),
    )
  })

  it('rejects a value that does not fit the kind', async () => {
    asRole('ADMIN')
    const error = expectErr(
      await CrmCommunicationBlockAdminService.create('u1', 'ws1', {
        ...input,
        value: 'sem-arroba',
      }),
    )
    expect(error.code).toBe('VALIDATION_ERROR')
    expect(repo.create).not.toHaveBeenCalled()
  })

  it('rejects an e-mail block scoped to WhatsApp', async () => {
    asRole('ADMIN')
    const error = expectErr(
      await CrmCommunicationBlockAdminService.create('u1', 'ws1', {
        ...input,
        channelScope: 'WHATSAPP',
      }),
    )
    expect(error.code).toBe('VALIDATION_ERROR')
  })

  it('rejects an expiry in the past', async () => {
    asRole('ADMIN')
    const error = expectErr(
      await CrmCommunicationBlockAdminService.create('u1', 'ws1', {
        ...input,
        expiresAt: '2020-01-01T00:00:00.000Z',
      }),
    )
    expect(error.code).toBe('VALIDATION_ERROR')
  })

  it('refuses a duplicate active block', async () => {
    asRole('ADMIN')
    repo.create.mockResolvedValue(ok(null))
    const error = expectErr(
      await CrmCommunicationBlockAdminService.create('u1', 'ws1', input),
    )
    expect(error.code).toBe('CRM_COMMUNICATION_BLOCK_EXISTS')
    expect(guard.invalidate).not.toHaveBeenCalled()
  })

  it('is forbidden to a regular member', async () => {
    asRole('MEMBER')
    const error = expectErr(
      await CrmCommunicationBlockAdminService.create('u1', 'ws1', input),
    )
    expect(error.code).toBe('FORBIDDEN')
    expect(repo.create).not.toHaveBeenCalled()
  })
})

describe('list and export', () => {
  it('lets a member read, converting the include flag', async () => {
    asRole('MEMBER')
    repo.list.mockResolvedValue(
      ok({ rows: [createFakeCrmCommunicationBlock()], total: 1 }),
    )
    const page = expectOk(
      await CrmCommunicationBlockAdminService.list('u1', 'ws1', {
        includeRemoved: 'true',
        page: 1,
        pageSize: 50,
      }),
    )
    expect(page.total).toBe(1)
    expect(repo.list).toHaveBeenCalledWith(
      'ws1',
      expect.objectContaining({ includeRemoved: true }),
    )
  })

  it('exports the active blocks as CSV and audits it', async () => {
    asRole('MEMBER')
    repo.listAllActive.mockResolvedValue(
      ok([createFakeCrmCommunicationBlock({ value: 'a@b.com' })]),
    )
    const csv = expectOk(
      await CrmCommunicationBlockAdminService.exportCsv('u1', 'ws1'),
    )
    expect(csv.split('\n')[0]).toContain('tipo,valor')
    expect(csv).toContain('a@b.com')
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'export' }),
    )
  })
})

describe('importCsv', () => {
  const csv =
    'valor,motivo\na@b.com,COMPLAINT\nA@B.com,COMPLAINT\nruim\nc@d.com,MANUAL'

  it('previews the counts without writing', async () => {
    asRole('ADMIN')
    repo.findActiveByTargets.mockResolvedValue(
      ok([{ kind: 'EMAIL', value: 'c@d.com', scope: 'ALL' }]),
    )
    const result = expectOk(
      await CrmCommunicationBlockAdminService.importCsv('u1', 'ws1', {
        csv,
        dryRun: true,
      }),
    )
    expect(result).toMatchObject({
      valid: 1,
      invalid: 1,
      duplicatesInFile: 1,
      alreadyBlocked: 1,
      created: null,
    })
    expect(repo.createMany).not.toHaveBeenCalled()
    expect(audit).not.toHaveBeenCalled()
  })

  it('imports only the new rows as IMPORT blocks', async () => {
    asRole('ADMIN')
    repo.createMany.mockResolvedValue(ok(1))
    const result = expectOk(
      await CrmCommunicationBlockAdminService.importCsv('u1', 'ws1', {
        csv: 'a@b.com',
        dryRun: false,
      }),
    )
    expect(result.created).toBe(1)
    expect(repo.createMany).toHaveBeenCalledWith([
      expect.objectContaining({
        workspaceId: 'ws1',
        kind: 'EMAIL',
        value: 'a@b.com',
        source: 'IMPORT',
        createdById: 'u1',
      }),
    ])
    expect(guard.invalidate).toHaveBeenCalledWith('ws1')
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'import' }),
    )
  })

  it('is forbidden to a member', async () => {
    asRole('MEMBER')
    const error = expectErr(
      await CrmCommunicationBlockAdminService.importCsv('u1', 'ws1', {
        csv: 'a@b.com',
        dryRun: true,
      }),
    )
    expect(error.code).toBe('FORBIDDEN')
  })
})

describe('unblock', () => {
  it('keeps the row and records who and why', async () => {
    asRole('OWNER')
    const active = createFakeCrmCommunicationBlock({ id: 'b1' })
    repo.findById.mockResolvedValue(ok(active))
    repo.remove.mockResolvedValue(
      ok({
        ...active,
        removedAt: new Date(),
        removedById: 'u1',
        removedReason: 'Cliente pediu para voltar',
      }),
    )
    const dto = expectOk(
      await CrmCommunicationBlockAdminService.unblock('u1', 'ws1', 'b1', {
        reason: 'Cliente pediu para voltar',
      }),
    )
    expect(dto.removedReason).toBe('Cliente pediu para voltar')
    expect(repo.remove).toHaveBeenCalledWith(
      'ws1',
      'b1',
      expect.objectContaining({
        removedById: 'u1',
        removedReason: 'Cliente pediu para voltar',
      }),
    )
    expect(guard.invalidate).toHaveBeenCalledWith('ws1')
    expect(audit).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'update', targetId: 'b1' }),
    )
  })

  it('answers not found for a missing or already removed block', async () => {
    asRole('OWNER')
    repo.findById.mockResolvedValue(
      ok(createFakeCrmCommunicationBlock({ removedAt: new Date() })),
    )
    const error = expectErr(
      await CrmCommunicationBlockAdminService.unblock('u1', 'ws1', 'b1', {
        reason: 'Engano',
      }),
    )
    expect(error.code).toBe('CRM_COMMUNICATION_BLOCK_NOT_FOUND')
    expect(repo.remove).not.toHaveBeenCalled()
  })

  it('is forbidden to a member', async () => {
    asRole('MEMBER')
    const error = expectErr(
      await CrmCommunicationBlockAdminService.unblock('u1', 'ws1', 'b1', {
        reason: 'Engano',
      }),
    )
    expect(error.code).toBe('FORBIDDEN')
  })
})

describe('checkMany', () => {
  it('returns only the blocked rows, per channel', async () => {
    asRole('MEMBER')
    const match = {
      origin: 'blocklist' as const,
      blockId: 'b1',
      kind: 'EMAIL' as const,
      value: 'a@b.com',
      reason: 'MANUAL' as const,
    }
    guard.filterBlocked.mockImplementation(async (_ws, _items, options) =>
      ok(options.channel === 'EMAIL' ? new Map([['r1', match]]) : new Map()),
    )
    const result = expectOk(
      await CrmCommunicationBlockAdminService.checkMany('u1', 'ws1', [
        { key: 'r1', email: 'a@b.com' },
        { key: 'r2', email: 'c@d.com' },
      ]),
    )
    expect(result).toEqual({
      r1: { blockedEmail: match, blockedPhone: null },
    })
  })
})

describe('timeline hook point', () => {
  it('survives a listener that throws', async () => {
    const off = onCommunicationBlockEvent(() => {
      throw new Error('timeline down')
    })
    await expect(
      emitCommunicationBlockEvent({
        workspaceId: 'ws1',
        action: 'blocked',
        actorId: 'u1',
      }),
    ).resolves.toBeUndefined()
    off()
  })
})
