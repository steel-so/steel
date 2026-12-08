import { describe, expect, it } from 'vitest'
import { buildMemberWhere } from '@/src/repositories/crm-mailing-list.repository'

describe('buildMemberWhere()', () => {
  it('should scope to the list with no extra conditions by default', () => {
    expect(buildMemberWhere('l1')).toEqual({ mailingListId: 'l1' })
  })

  it('should map status, temperature and stage to exact matches', () => {
    expect(
      buildMemberWhere('l1', {
        status: 'BLOCKED',
        temperature: 'HOT',
        leadStage: 'QUALIFIED',
      }),
    ).toEqual({
      mailingListId: 'l1',
      status: 'BLOCKED',
      temperature: 'HOT',
      leadStage: 'QUALIFIED',
    })
  })

  it('should split a "City - UF" location into city and state', () => {
    expect(buildMemberWhere('l1', { location: 'Recife - PE' }).AND).toEqual([
      {
        city: { contains: 'Recife', mode: 'insensitive' },
        state: { contains: 'PE', mode: 'insensitive' },
      },
    ])
  })

  it('should match a bare location against city or state', () => {
    expect(buildMemberWhere('l1', { location: 'PE' }).AND).toEqual([
      {
        OR: [
          { city: { contains: 'PE', mode: 'insensitive' } },
          { state: { contains: 'PE', mode: 'insensitive' } },
        ],
      },
    ])
  })

  it('should combine company, origin and free text', () => {
    const where = buildMemberWhere('l1', {
      company: 'Acme',
      origin: 'Apollo',
      q: 'ana',
    })
    expect(where.AND).toHaveLength(3)
  })
})
