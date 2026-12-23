import { beforeEach, describe, expect, it, vi } from 'vitest'
import { crmListMailingListsTool } from '@/src/lib/ai/tools/crm/mailing-lists'
import { ok } from '@/src/lib/result'
import { CrmMailingListService } from '@/src/services/crm-mailing-list.service'
import type { CrmMailingListDTO } from '@/types/crm-email-marketing'
import { expectOk, ME, run, WS } from './ai-tools-crm.fixtures'

vi.mock('@/src/services/crm-mailing-list.service', () => ({
  CrmMailingListService: { list: vi.fn() },
}))

const svc = vi.mocked(CrmMailingListService)

const list = (over: Partial<CrmMailingListDTO>): CrmMailingListDTO => ({
  id: 'ml1',
  name: 'Clientes ativos',
  description: null,
  rating: null,
  archivedAt: null,
  memberCount: 12,
  workspaceId: WS,
  createdById: ME,
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  ...over,
})

beforeEach(() => {
  svc.list.mockResolvedValue(
    ok([
      list({}),
      list({ id: 'ml2', name: 'Prospects saúde', memberCount: 3 }),
    ]),
  )
})

describe('crm_list_mailing_lists', () => {
  it('lists every list with no argument at all', async () => {
    const out = expectOk(await run(crmListMailingListsTool, {}))
    const data = out.data as { total: number; items: Array<{ id: string }> }
    expect(data.total).toBe(2)
    expect(data.items.map((i) => i.id)).toEqual(['ml1', 'ml2'])
    expect(out.summary).toBe('2 lista(s) encontrada(s)')
    expect(svc.list).toHaveBeenCalledWith(ME, WS, { archived: 'exclude' })
  })

  it('treats null and blank filters as no filter', async () => {
    const out = expectOk(
      await run(crmListMailingListsTool, {
        query: '',
        includeArchived: null,
      }),
    )
    expect((out.data as { total: number }).total).toBe(2)
  })

  it('filters by name and can include archived lists', async () => {
    const out = expectOk(
      await run(crmListMailingListsTool, {
        query: 'saude',
        includeArchived: true,
      }),
    )
    expect((out.data as { total: number }).total).toBe(1)
    expect(svc.list).toHaveBeenCalledWith(ME, WS, { archived: 'include' })
  })

  it.each(['listas', 'minhas listas', 'todas as listas'])(
    'does not filter by the generic words "%s"',
    async (query) => {
      const out = expectOk(await run(crmListMailingListsTool, { query }))
      expect((out.data as { total: number }).total).toBe(2)
    },
  )

  it('drops generic words but keeps the real name filter', async () => {
    const out = expectOk(
      await run(crmListMailingListsTool, { query: 'minhas listas de saude' }),
    )
    expect((out.data as { total: number }).total).toBe(1)
  })

  it.each([
    'qa-lista-i',
    'QA-Lista-I',
    'qa lista i',
    'lista qa-lista-i',
    'minhas listas qa-lista-i',
  ])('finds a list whose name has a generic word: "%s"', async (query) => {
    svc.list.mockResolvedValue(
      ok([list({}), list({ id: 'ml3', name: 'qa-lista-i', memberCount: 1 })]),
    )
    const out = expectOk(await run(crmListMailingListsTool, { query }))
    const data = out.data as { total: number; items: Array<{ id: string }> }
    expect(data.total).toBe(1)
    expect(data.items[0]?.id).toBe('ml3')
  })

  it('matches names with accents and any case', async () => {
    const out = expectOk(
      await run(crmListMailingListsTool, { query: 'PROSPECTS SAÚDE' }),
    )
    expect((out.data as { total: number }).total).toBe(1)
  })
})
