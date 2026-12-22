import { beforeEach, describe, expect, it, vi } from 'vitest'
import { crmMailingListMemberConflict, notFound } from '@/src/errors'
import {
  crmAddLeadsToListTool,
  crmCreateMailingListTool,
  MAX_LEADS_PER_CALL,
} from '@/src/lib/ai/tools/crm/mailing-list-write'
import { err, ok } from '@/src/lib/result'
import { CrmLeadService } from '@/src/services/crm-lead.service'
import { CrmMailingListService } from '@/src/services/crm-mailing-list.service'
import type { CrmMailingListDTO } from '@/types/crm-email-marketing'
import {
  expectErr,
  expectOk,
  forbiddenErr,
  lead,
  ME,
  previewOf,
  run,
  WS,
} from './ai-tools-crm.fixtures'

vi.mock('@/src/services/crm-mailing-list.service', () => ({
  CrmMailingListService: {
    list: vi.fn(),
    create: vi.fn(),
    addMember: vi.fn(),
  },
}))
vi.mock('@/src/services/crm-lead.service', () => ({
  CrmLeadService: { getById: vi.fn(), list: vi.fn() },
}))

const lists = vi.mocked(CrmMailingListService)
const leads = vi.mocked(CrmLeadService)

const listDto = (over: Partial<CrmMailingListDTO>): CrmMailingListDTO => ({
  id: 'ml1',
  name: 'Clientes ativos',
  description: null,
  rating: null,
  archivedAt: null,
  memberCount: 0,
  workspaceId: WS,
  createdById: ME,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  ...over,
})

beforeEach(() => {
  vi.clearAllMocks()
  lists.list.mockResolvedValue(ok([listDto({})]))
  lists.create.mockResolvedValue(ok(listDto({ id: 'ml9', name: 'Dentistas' })))
  lists.addMember.mockResolvedValue(ok({} as never))
  const all = [
    lead({ id: 'l1', name: 'Ana', emails: ['ana@x.com'], phones: ['1199'] }),
    lead({ id: 'l2', name: 'Bia', emails: ['bia@x.com'], phones: [] }),
    lead({ id: 'l3', name: 'Caio', emails: [], phones: ['1188'] }),
    lead({ id: 'l4', name: 'Duda', emails: [], phones: [] }),
  ]
  leads.getById.mockImplementation(async (_actor, _ws, id) => {
    const found = all.find((l) => l.id === id)
    return found ? ok(found) : err(notFound('CrmLead'))
  })
})

describe('crm_create_mailing_list', () => {
  it('creates an empty list in the workspace of the actor', async () => {
    const out = expectOk(
      await run(crmCreateMailingListTool, { name: 'Dentistas' }),
    )
    expect(lists.create).toHaveBeenCalledWith(ME, WS, {
      name: 'Dentistas',
      description: undefined,
    })
    expect(out.summary).toBe('Lista “Dentistas” criada (vazia)')
    expect(out.data).toEqual({ id: 'ml9', name: 'Dentistas' })
  })

  it('previews without writing and says nothing is sent', async () => {
    const out = expectOk(
      await previewOf(crmCreateMailingListTool, { name: 'Dentistas' }),
    )
    expect(out.title).toBe('Criar a lista “Dentistas”')
    expect(out.summary).toContain('não envia nada')
    expect(lists.create).not.toHaveBeenCalled()
  })

  it('refuses a name that an existing list already has', async () => {
    const error = expectErr(
      await run(crmCreateMailingListTool, { name: 'clientes ATIVOS' }),
      'VALIDATION_ERROR',
    )
    expect(error.message).toContain('Já existe uma lista')
    expect(lists.create).not.toHaveBeenCalled()
  })

  it('warns about a repeated name in the preview, before the card', async () => {
    expectErr(
      await previewOf(crmCreateMailingListTool, { name: 'Clientes ativos' }),
      'VALIDATION_ERROR',
    )
  })

  it('rejects a blank name', () => {
    expectErr(
      crmCreateMailingListTool.parse({ name: '  ' }),
      'VALIDATION_ERROR',
    )
  })

  it('returns the permission error of the service', async () => {
    lists.create.mockResolvedValue(err(forbiddenErr as never))
    expectErr(
      await run(crmCreateMailingListTool, { name: 'Dentistas' }),
      'FORBIDDEN',
    )
  })
})

describe('crm_add_leads_to_list', () => {
  describe('leads given by phone, e-mail or name', () => {
    beforeEach(() => {
      leads.list.mockResolvedValue(
        ok([
          lead({
            id: 'l1',
            name: 'Ana Souza',
            emails: ['ana@x.com'],
            phones: ['+55 (13) 99127-9910'],
          }),
          lead({ id: 'l2', name: 'Bia Lima', emails: ['bia@x.com'] }),
          lead({ id: 'l3', name: 'Ana Costa', phones: ['1188887777'] }),
          lead({ id: 'l4', name: 'ana  souza', emails: [], phones: [] }),
        ]),
      )
      leads.getById.mockImplementation(async (_actor, _ws, id) =>
        ok(
          lead({
            id,
            name: `Lead ${id}`,
            emails: ['a@x.com'],
            phones: ['11999990000'],
          }),
        ),
      )
    })

    it('resolves a phone typed without mask or country code', async () => {
      const out = expectOk(
        await run(crmAddLeadsToListTool, {
          listName: 'Clientes ativos',
          leads: ['5513991279910'],
        }),
      )
      expect(lists.addMember).toHaveBeenCalledTimes(1)
      expect(lists.addMember.mock.calls[0]?.[3]).toMatchObject({ leadId: 'l1' })
      expect(out.data).toMatchObject({ added: 1 })
    })

    it('resolves an e-mail and a unique full name together', async () => {
      const out = expectOk(
        await run(crmAddLeadsToListTool, {
          listId: 'ml1',
          leads: ['ANA@x.com', 'bia lima'],
        }),
      )
      expect(out.data).toMatchObject({ added: 2 })
    })

    it('never picks a lead by part of a name', async () => {
      const error = expectErr(
        await run(crmAddLeadsToListTool, {
          listId: 'ml1',
          leads: ['Lima', 'Bia'],
        }),
        'VALIDATION_ERROR',
      )
      expect(error.message).toContain('Nenhum lead do CRM')
      expect(lists.addMember).not.toHaveBeenCalled()
    })

    it('shows in the card who really enters, not the typed count', async () => {
      const preview = expectOk(
        await previewOf(crmAddLeadsToListTool, {
          listId: 'ml1',
          leads: ['5513991279910', 'ninguem'],
        }),
      )
      expect(preview.title).toContain('Adicionar 1 lead(s)')
      expect(JSON.stringify(preview.fields)).toContain('Ana Souza')
      expect(JSON.stringify(preview.fields)).toContain('Não encontrados')
      expect(lists.addMember).not.toHaveBeenCalled()
    })

    it('limits ids and refs together to the per-call maximum', () => {
      const half = Array.from({ length: MAX_LEADS_PER_CALL }, (_, i) => `x${i}`)
      expectErr(
        crmAddLeadsToListTool.parse({
          listId: 'ml1',
          leadIds: ['l1'],
          leads: half,
        }),
        'VALIDATION_ERROR',
      )
    })

    it('does not guess an ambiguous name and says so', async () => {
      const out = expectOk(
        await run(crmAddLeadsToListTool, {
          listId: 'ml1',
          leads: ['Ana Souza', '5513991279910', 'ninguem'],
        }),
      )
      expect(out.data).toMatchObject({ added: 1 })
      expect(out.summary).toContain('1 não encontrado(s) no CRM')
      expect(out.summary).toContain('1 ambíguo(s)')
    })

    it('refuses when no lead of the CRM matches', async () => {
      const error = expectErr(
        await run(crmAddLeadsToListTool, {
          listId: 'ml1',
          leads: ['5599000000000'],
        }),
        'VALIDATION_ERROR',
      )
      expect(error.message).toContain('Nenhum lead do CRM')
      expect(lists.addMember).not.toHaveBeenCalled()
    })

    it('asks for leads or leadIds', () => {
      expectErr(
        crmAddLeadsToListTool.parse({ listId: 'ml1' }),
        'VALIDATION_ERROR',
      )
    })
  })

  it('adds existing leads with their contact and counts each case', async () => {
    const out = expectOk(
      await run(crmAddLeadsToListTool, {
        listId: 'ml1',
        leadIds: ['l1', 'l2', 'l3', 'l4'],
      }),
    )
    expect(lists.addMember).toHaveBeenCalledTimes(3)
    expect(lists.addMember).toHaveBeenCalledWith(ME, WS, 'ml1', {
      leadId: 'l1',
      name: 'Ana',
      email: 'ana@x.com',
      phone: '1199',
    })
    expect(out.data).toMatchObject({
      listId: 'ml1',
      added: 3,
      already: 0,
      noContact: 1,
      missing: 0,
      emailOnly: 1,
      phoneOnly: 1,
    })
    expect(out.summary).toContain('3 adicionado(s)')
    expect(out.summary).toContain('1 sem e-mail nem telefone')
    expect(out.summary).toContain('1 só com e-mail (não recebem WhatsApp)')
    expect(out.summary).toContain('1 só com telefone (não recebem e-mail)')
  })

  it('does not duplicate a lead that is already in the list', async () => {
    lists.addMember.mockResolvedValue(err(crmMailingListMemberConflict()))
    const out = expectOk(
      await run(crmAddLeadsToListTool, {
        listId: 'ml1',
        leadIds: ['l1', 'l2'],
      }),
    )
    expect(out.data).toMatchObject({ added: 0, already: 2, failed: 0 })
    expect(out.summary).toContain('2 já estava(m) na lista')
  })

  it('counts an id that is not a lead of this workspace and never adds it', async () => {
    const out = expectOk(
      await run(crmAddLeadsToListTool, {
        listId: 'ml1',
        leadIds: ['lead-of-another-workspace', 'l1'],
      }),
    )
    expect(out.data).toMatchObject({ added: 1, missing: 1 })
    expect(lists.addMember).toHaveBeenCalledTimes(1)
    expect(leads.getById).toHaveBeenCalledTimes(2)
    expect(leads.getById).toHaveBeenCalledWith(
      ME,
      WS,
      'lead-of-another-workspace',
    )
  })

  it('handles a repeated id once', async () => {
    expectOk(
      await run(crmAddLeadsToListTool, {
        listId: 'ml1',
        leadIds: ['l1', 'l1'],
      }),
    )
    expect(lists.addMember).toHaveBeenCalledTimes(1)
  })

  it('finds the list by exact name when there is no id', async () => {
    const out = expectOk(
      await run(crmAddLeadsToListTool, {
        listName: 'clientes ativos',
        leadIds: ['l1'],
      }),
    )
    expect(lists.addMember).toHaveBeenCalledWith(
      ME,
      WS,
      'ml1',
      expect.anything(),
    )
    expect(out.target).toMatchObject({ type: 'crm_mailing_list', id: 'ml1' })
  })

  it('does not guess between lists with the same name', async () => {
    lists.list.mockResolvedValue(ok([listDto({}), listDto({ id: 'ml2' })]))
    const error = expectErr(
      await run(crmAddLeadsToListTool, {
        listName: 'Clientes ativos',
        leadIds: ['l1'],
      }),
      'VALIDATION_ERROR',
    )
    expect(error.message).toContain('Mais de uma lista')
    expect(lists.addMember).not.toHaveBeenCalled()
  })

  it('refuses a list id that is not in the workspace', async () => {
    expectErr(
      await run(crmAddLeadsToListTool, { listId: 'other', leadIds: ['l1'] }),
      'VALIDATION_ERROR',
    )
    expect(lists.addMember).not.toHaveBeenCalled()
  })

  it('needs a list and at least one lead, with a cap per call', () => {
    expectErr(
      crmAddLeadsToListTool.parse({ leadIds: ['l1'] }),
      'VALIDATION_ERROR',
    )
    expectErr(
      crmAddLeadsToListTool.parse({ listId: 'ml1', leadIds: [] }),
      'VALIDATION_ERROR',
    )
    const tooMany = Array.from(
      { length: MAX_LEADS_PER_CALL + 1 },
      (_, i) => `l${i}`,
    )
    expectErr(
      crmAddLeadsToListTool.parse({ listId: 'ml1', leadIds: tooMany }),
      'VALIDATION_ERROR',
    )
  })

  it('returns the real error when nothing could be added', async () => {
    lists.addMember.mockResolvedValue(err(forbiddenErr as never))
    expectErr(
      await run(crmAddLeadsToListTool, { listId: 'ml1', leadIds: ['l1'] }),
      'FORBIDDEN',
    )
  })

  it('reports failures but keeps what was added', async () => {
    lists.addMember
      .mockResolvedValueOnce(ok({} as never))
      .mockResolvedValueOnce(err(forbiddenErr as never))
    const out = expectOk(
      await run(crmAddLeadsToListTool, {
        listId: 'ml1',
        leadIds: ['l1', 'l2'],
      }),
    )
    expect(out.data).toMatchObject({ added: 1, failed: 1 })
    expect(out.summary).toContain('1 com falha')
  })

  it('previews the list and the count, writing nothing', async () => {
    const out = expectOk(
      await previewOf(crmAddLeadsToListTool, {
        listId: 'ml1',
        leadIds: ['l1', 'l2'],
      }),
    )
    expect(out.title).toBe('Adicionar 2 lead(s) à lista “Clientes ativos”')
    expect(out.summary).toContain('Não envia nada')
    expect(lists.addMember).not.toHaveBeenCalled()
  })
})
