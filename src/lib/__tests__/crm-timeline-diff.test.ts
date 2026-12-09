import { describe, expect, it } from 'vitest'
import {
  describeDiff,
  diffFields,
  formatDateTimeSp,
  formatValue,
  isSensitiveField,
  maskSnapshot,
  maskValue,
  toTimelineJson,
} from '@/src/lib/crm-timeline/diff'

describe('diffFields', () => {
  it('returns only the tracked fields that changed, with labels', () => {
    const changes = diffFields(
      { jobTitle: 'Gerente', city: 'Recife', ignored: 1 },
      { jobTitle: 'Diretor', city: 'Recife', ignored: 2 },
      ['jobTitle', 'city'],
    )
    expect(changes).toEqual([
      {
        field: 'jobTitle',
        label: 'Cargo',
        before: 'Gerente',
        after: 'Diretor',
      },
    ])
  })

  it('treats a missing key as null and compares arrays by value', () => {
    expect(
      diffFields({ emails: ['a@x.com'] }, { emails: ['a@x.com'] }, ['emails']),
    ).toEqual([])
    expect(diffFields({}, { city: 'Rio' }, ['city'])[0]).toMatchObject({
      before: null,
      after: 'Rio',
    })
  })

  it('serializes dates as ISO and decimals as strings', () => {
    const decimal = { toFixed: () => '10.00', toString: () => '10.00' }
    expect(toTimelineJson(new Date('2026-12-08T15:30:00.000Z'))).toBe(
      '2026-12-08T15:30:00.000Z',
    )
    expect(toTimelineJson(decimal)).toBe('10.00')
  })

  it('masks sensitive fields on both sides', () => {
    const [change] = diffFields(
      { cnpj: '12345678000190' },
      { cnpj: '99999999000199' },
      ['cnpj'],
    )
    expect(change.before).toBe('••••••0190')
    expect(change.after).toBe('••••••0199')
  })
})

describe('masking', () => {
  it('detects document ids and tokens', () => {
    expect(isSensitiveField('signerDocument')).toBe(true)
    expect(isSensitiveField('shareToken')).toBe(true)
    expect(isSensitiveField('jobTitle')).toBe(false)
  })

  it('keeps only the tail of a masked value', () => {
    expect(maskValue('abcdefgh')).toBe('••••••efgh')
    expect(maskValue('ab')).toBe('••••••')
    expect(maskValue(null)).toBeNull()
  })

  it('masks stored snapshots once', () => {
    const masked = maskSnapshot({ token: 'secret-token-1234', city: 'Rio' })
    expect(masked).toEqual({ token: '••••••1234', city: 'Rio' })
    expect(maskSnapshot(masked)).toEqual(masked)
  })
})

describe('formatting', () => {
  it('shows UTC instants in America/Sao_Paulo', () => {
    expect(formatDateTimeSp(new Date('2026-12-08T15:30:00.000Z'))).toBe(
      '08/12/2026 12:30',
    )
  })

  it('formats values for the diff view', () => {
    expect(formatValue(null)).toBe('—')
    expect(formatValue('')).toBe('—')
    expect(formatValue(true)).toBe('Sim')
    expect(formatValue(['a', 'b'])).toBe('a, b')
    expect(formatValue('2026-12-08T15:30:00.000Z')).toBe('08/12/2026 12:30')
    expect(formatValue({ score: 10 })).toBe('Score: 10')
  })

  it('builds readable before/after lines', () => {
    expect(
      describeDiff(
        { jobTitle: 'Gerente' },
        { jobTitle: 'Diretor', city: 'Rio' },
      ),
    ).toEqual([
      { label: 'Cargo', before: 'Gerente', after: 'Diretor' },
      { label: 'Cidade', before: '—', after: 'Rio' },
    ])
    expect(describeDiff(null, null)).toEqual([])
  })

  it('translates block reason and origin to pt-BR', () => {
    expect(describeDiff(null, { reason: 'Spam', origin: 'STEEL' })).toEqual([
      { label: 'Motivo', before: '—', after: 'Spam' },
      { label: 'Origem do bloqueio', before: '—', after: 'Steel' },
    ])
  })
})
