import { describe, expect, it, vi } from 'vitest'
import { ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-activity.repository')

import { CrmActivityRepository } from '@/src/repositories/crm-activity.repository'
import { recordCrmActivity } from '../crm-activity-recorder'

const mockedActivityRepo = vi.mocked(CrmActivityRepository)

describe('recordCrmActivity()', () => {
  it('should do nothing when the record has no id', async () => {
    await recordCrmActivity({
      workspaceId: 'ws1',
      actorUserId: 'u1',
      entity: 'company',
      event: 'created',
      record: { name: 'Acme' },
    })

    expect(mockedActivityRepo.record).not.toHaveBeenCalled()
  })

  it('should use the record id as the link for its own entity', async () => {
    mockedActivityRepo.record.mockResolvedValue(ok({} as never))

    await recordCrmActivity({
      workspaceId: 'ws1',
      actorUserId: 'u1',
      entity: 'company',
      event: 'created',
      record: { id: 'c1', name: 'Acme' },
    })

    expect(mockedActivityRepo.record).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: 'ws1',
        actorUserId: 'u1',
        action: 'CREATED',
        entity: 'company',
        entityId: 'c1',
        companyId: 'c1',
        personId: undefined,
        opportunityId: undefined,
        summary: 'criou Empresa Acme',
      }),
    )
  })

  it('should resolve links from FKs for a child entity', async () => {
    mockedActivityRepo.record.mockResolvedValue(ok({} as never))

    await recordCrmActivity({
      workspaceId: 'ws1',
      actorUserId: 'u1',
      entity: 'task',
      event: 'updated',
      record: {
        id: 't1',
        title: 'Ligar pro cliente',
        companyId: 'c1',
        personId: 'p1',
        opportunityId: 'o1',
      },
    })

    expect(mockedActivityRepo.record).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'task',
        entityId: 't1',
        action: 'UPDATED',
        companyId: 'c1',
        personId: 'p1',
        opportunityId: 'o1',
        summary: 'atualizou Tarefa Ligar pro cliente',
      }),
    )
  })

  it('should fall back to pointOfContactId when personId is absent', async () => {
    mockedActivityRepo.record.mockResolvedValue(ok({} as never))

    await recordCrmActivity({
      workspaceId: 'ws1',
      actorUserId: 'u1',
      entity: 'opportunity',
      event: 'deleted',
      record: { id: 'o1', name: 'Negócio X', pointOfContactId: 'p2' },
    })

    expect(mockedActivityRepo.record).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'opportunity',
        entityId: 'o1',
        personId: 'p2',
        summary: 'removeu Oportunidade Negócio X',
      }),
    )
  })

  it('should omit the record name from the summary when absent', async () => {
    mockedActivityRepo.record.mockResolvedValue(ok({} as never))

    await recordCrmActivity({
      workspaceId: 'ws1',
      actorUserId: 'u1',
      entity: 'note',
      event: 'created',
      record: { id: 'n1' },
    })

    expect(mockedActivityRepo.record).toHaveBeenCalledWith(
      expect.objectContaining({ summary: 'criou Nota' }),
    )
  })

  it('should ignore a non-string or empty id', async () => {
    await recordCrmActivity({
      workspaceId: 'ws1',
      actorUserId: 'u1',
      entity: 'task',
      event: 'created',
      record: { id: 42 },
    })
    await recordCrmActivity({
      workspaceId: 'ws1',
      actorUserId: 'u1',
      entity: 'task',
      event: 'created',
      record: { id: '' },
    })

    expect(mockedActivityRepo.record).not.toHaveBeenCalled()
  })

  it('should link a person to itself and ignore blank FKs', async () => {
    mockedActivityRepo.record.mockResolvedValue(ok({} as never))

    await recordCrmActivity({
      workspaceId: 'ws1',
      actorUserId: 'u1',
      entity: 'person',
      event: 'updated',
      record: { id: 'p1', name: '', companyId: '', opportunityId: null },
    })

    expect(mockedActivityRepo.record).toHaveBeenCalledWith(
      expect.objectContaining({
        entity: 'person',
        personId: 'p1',
        companyId: undefined,
        opportunityId: undefined,
        summary: 'atualizou Pessoa',
      }),
    )
  })

  it('should record a lead stage change with the transition', async () => {
    mockedActivityRepo.record.mockResolvedValue(ok({} as never))

    await recordCrmActivity({
      workspaceId: 'ws1',
      actorUserId: 'u1',
      entity: 'lead',
      event: 'stage_changed',
      record: { id: 'l1', name: 'Ana' },
      fields: ['NEW → WON'],
    })

    expect(mockedActivityRepo.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'STAGE_CHANGED',
        entity: 'lead',
        entityId: 'l1',
        summary: 'mudou de etapa Lead Ana (NEW → WON)',
      }),
    )
  })

  it('should list only changed field names for a settings update', async () => {
    mockedActivityRepo.record.mockResolvedValue(ok({} as never))

    await recordCrmActivity({
      workspaceId: 'ws1',
      actorUserId: 'u1',
      entity: 'settings',
      event: 'updated',
      record: { id: 'ws1' },
      fields: ['currency', 'timezone'],
    })

    expect(mockedActivityRepo.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'UPDATED',
        entity: 'settings',
        summary: 'atualizou Configuração (currency, timezone)',
      }),
    )
  })

  it('should record workflow activation', async () => {
    mockedActivityRepo.record.mockResolvedValue(ok({} as never))

    await recordCrmActivity({
      workspaceId: 'ws1',
      actorUserId: 'u1',
      entity: 'workflow',
      event: 'activated',
      record: { id: 'w1', name: 'Boas-vindas' },
    })

    expect(mockedActivityRepo.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'ACTIVATED',
        summary: 'ativou Automação Boas-vindas',
      }),
    )
  })
})
