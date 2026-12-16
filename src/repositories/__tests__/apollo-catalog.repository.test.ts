import { afterEach, describe, expect, it } from 'vitest'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { ApolloKeywordRepository as Keywords } from '../apollo-keyword.repository'
import { ApolloSegmentRepository as Segments } from '../apollo-segment.repository'

// The catalog is global (not wiped by the integration setup): clean it here.
afterEach(async () => {
  await prisma.apolloKeyword.deleteMany()
  await prisma.apolloSegment.deleteMany()
})

const health = {
  slug: 'saude',
  name: 'Saúde',
  synonyms: ['saude', 'hospital'],
  naicsCodes: ['622110'],
  sicCodes: ['8062'],
}

describe('ApolloSegmentRepository', () => {
  it('creates a pending segment and keeps edits on re-run', async () => {
    const first = expectOk(await Segments.createIfMissing(health))
    expect(first.active).toBe(false)
    await Segments.update(first.id, { active: true, name: 'Saúde 2' })

    const again = expectOk(await Segments.createIfMissing(health))
    expect(again.id).toBe(first.id)
    expect(again.name).toBe('Saúde 2')
    expect(again.active).toBe(true)
  })

  it('lists only active segments when asked', async () => {
    await Segments.createIfMissing(health)
    await Segments.createIfMissing({
      ...health,
      slug: 'varejo',
      name: 'Varejo',
      active: true,
    })
    expect(expectOk(await Segments.list())).toHaveLength(2)
    const active = expectOk(await Segments.list(true))
    expect(active.map((s) => s.slug)).toEqual(['varejo'])
  })
})

describe('ApolloKeywordRepository', () => {
  it('dedupes by normalized term, across calls and origins', async () => {
    const terms = ['Hospital', 'hospital ', 'Clínica', 'clinica']
    expect(expectOk(await Keywords.addMany(terms, 'SEED'))).toBe(2)
    const harvested = ['HOSPITAL', 'telemedicine']
    expect(expectOk(await Keywords.addMany(harvested, 'HARVEST'))).toBe(1)

    const all = expectOk(await Keywords.list({}))
    expect(all).toHaveLength(3)
    const hospital = all.find((k) => k.normalizedTerm === 'hospital')
    expect(hospital?.origin).toBe('SEED')
  })

  it('records a count: zero makes the keyword inactive', async () => {
    await Keywords.addMany(['a', 'b'], 'SEED')
    const [a, b] = expectOk(await Keywords.list({}))
    expect(a.status).toBe('PENDING')
    const at = new Date('2026-12-16T10:00:00Z')
    const counted = expectOk(await Keywords.recordCount(a.id, 12, at))
    const empty = expectOk(await Keywords.recordCount(b.id, 0, at))
    expect(counted).toMatchObject({
      status: 'ACTIVE',
      lastCount: 12,
      lastCountAt: at,
    })
    expect(empty).toMatchObject({ status: 'INACTIVE', lastCount: 0 })
  })

  it('orders validation by never counted first, then stalest', async () => {
    await Keywords.addMany(['old', 'fresh', 'never'], 'SEED')
    const rows = expectOk(await Keywords.list({}))
    const id = (t: string) => rows.find((k) => k.term === t)?.id as string
    await Keywords.recordCount(id('old'), 1, new Date('2026-01-01'))
    await Keywords.recordCount(id('fresh'), 1, new Date('2026-12-01'))

    const stale = new Date('2027-01-01')
    const queue = expectOk(await Keywords.listForValidation(10, stale))
    expect(queue.map((k) => k.term)).toEqual(['never', 'old', 'fresh'])

    // Only what is older than the cutoff (and never counted) is due.
    const due = expectOk(
      await Keywords.listForValidation(10, new Date('2026-06-01')),
    )
    expect(due.map((k) => k.term)).toEqual(['never', 'old'])
  })

  it('leaves keywords the admin switched off out of the validation', async () => {
    await Keywords.addMany(['off', 'on'], 'SEED')
    const rows = expectOk(await Keywords.list({}))
    const off = rows.find((k) => k.term === 'off')
    await Keywords.update(off?.id as string, { status: 'DISABLED' })
    const due = expectOk(
      await Keywords.listForValidation(10, new Date('2027-01-01')),
    )
    expect(due.map((k) => k.term)).toEqual(['on'])
  })

  it('never lets a count change or re-enable a disabled keyword', async () => {
    await Keywords.addMany(['locked'], 'SEED')
    const [row] = expectOk(await Keywords.list({}))
    await Keywords.update(row.id, { status: 'DISABLED' })
    const after = expectOk(
      await Keywords.recordCount(row.id, 900, new Date('2026-12-16')),
    )
    expect(after).toMatchObject({
      status: 'DISABLED',
      lastCount: null,
      lastCountAt: null,
    })
  })

  it('links keywords to a segment and filters by it', async () => {
    const segment = expectOk(await Segments.createIfMissing(health))
    await Keywords.addMany(['hospital'], 'SEED', segment.id)
    await Keywords.addMany(['loose'], 'MANUAL')
    const rows = expectOk(await Keywords.list({ segmentId: segment.id }))
    expect(rows.map((k) => k.term)).toEqual(['hospital'])
  })
})
