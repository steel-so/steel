import { describe, expect, it } from 'vitest'
import {
  atRiskAlertText,
  decideThreshold,
  formatRemaining,
  isAtRisk,
  joinList,
  pluralize,
  progressAlertText,
  reachedAlertText,
  remainingSentence,
} from '@/src/lib/crm-goals/alerts'

const weekly = { periodicity: 'WEEKLY', custom: false, teamName: null } as const

describe('pluralize() and joinList()', () => {
  it('uses the singular only for exactly 1', () => {
    expect(pluralize(1, 'reunião', 'reuniões')).toBe('1 reunião')
    expect(pluralize(0, 'reunião', 'reuniões')).toBe('0 reuniões')
    expect(pluralize(2, 'proposta', 'propostas')).toBe('2 propostas')
  })

  it('joins with commas and "e"', () => {
    expect(joinList(['a'])).toBe('a')
    expect(joinList(['a', 'b'])).toBe('a e b')
    expect(joinList(['a', 'b', 'c'])).toBe('a, b e c')
  })
})

describe('remaining text', () => {
  it('formats counts and money', () => {
    expect(formatRemaining('PROPOSALS_SENT', 2)).toBe('2 propostas')
    expect(formatRemaining('MEETINGS_DONE', 1)).toBe('1 reunião')
    expect(formatRemaining('SALES_VALUE', 1500)).toContain('em vendas')
    expect(formatRemaining('MRR', 500)).toContain('de MRR')
  })

  it('lists every unmet goal with the right verb number', () => {
    expect(
      remainingSentence([
        { metric: 'PROPOSALS_SENT', remaining: 2 },
        { metric: 'MEETINGS_DONE', remaining: 1 },
      ]),
    ).toBe('Faltam 2 propostas e 1 reunião para concluir')
    expect(remainingSentence([{ metric: 'MEETINGS_DONE', remaining: 1 }])).toBe(
      'Falta 1 reunião para concluir',
    )
    expect(remainingSentence([{ metric: 'MEETINGS_DONE', remaining: 3 }])).toBe(
      'Faltam 3 reuniões para concluir',
    )
    expect(remainingSentence([{ metric: 'MEETINGS_DONE', remaining: 0 }])).toBe(
      '',
    )
  })
})

describe('alert texts', () => {
  it('writes the weekly progress example', () => {
    const text = progressAlertText({
      subject: weekly,
      threshold: 80,
      unmet: [
        { metric: 'PROPOSALS_SENT', remaining: 2 },
        { metric: 'MEETINGS_DONE', remaining: 1 },
      ],
    })
    expect(`${text.title} ${text.body}`).toBe(
      'Você atingiu 80% da meta semanal! Faltam 2 propostas e 1 reunião para concluir',
    )
  })

  it('names the team on team goals and the custom range', () => {
    const text = progressAlertText({
      subject: { periodicity: 'MONTHLY', custom: true, teamName: 'Vendas' },
      threshold: 50,
      unmet: [],
    })
    expect(text.title).toBe('A equipe Vendas atingiu 50% da meta do período!')
    expect(text.body).toBe('')
  })

  it('announces a reached goal and what is still open elsewhere', () => {
    const text = reachedAlertText({
      subject: weekly,
      unmet: [{ metric: 'MEETINGS_DONE', remaining: 1 }],
    })
    expect(text.title).toBe('Meta concluída! Você concluiu a meta semanal.')
    expect(text.body).toBe('Ainda em aberto: Falta 1 reunião.')
  })

  it('warns about risk with the time left', () => {
    const text = atRiskAlertText({
      subject: weekly,
      pct: 30,
      msRemaining: 20 * 60 * 60 * 1000,
      unmet: [{ metric: 'PROPOSALS_SENT', remaining: 7 }],
    })
    expect(text.title).toBe('Atenção: Sua meta semanal está em risco')
    expect(text.body).toBe(
      'Só 30% concluído e restam 20 horas. Faltam 7 propostas para concluir.',
    )
  })
})

describe('decideThreshold()', () => {
  const thresholds = [50, 80, 100]

  it('sends nothing below the first threshold', () => {
    expect(
      decideThreshold({ pct: 49, thresholds, alreadySent: new Set() }),
    ).toEqual({ send: null, record: [] })
  })

  it('sends the highest crossed and records the skipped ones', () => {
    expect(
      decideThreshold({ pct: 85, thresholds, alreadySent: new Set() }),
    ).toEqual({ send: 80, record: [50, 80] })
  })

  it('is idempotent: a sent threshold never fires again', () => {
    expect(
      decideThreshold({ pct: 85, thresholds, alreadySent: new Set([50, 80]) }),
    ).toEqual({ send: null, record: [] })
    expect(
      decideThreshold({ pct: 100, thresholds, alreadySent: new Set([50, 80]) }),
    ).toEqual({ send: 100, record: [100] })
  })

  it('always includes 100 and ignores invalid values', () => {
    expect(
      decideThreshold({
        pct: 120,
        thresholds: [30, 0, 150],
        alreadySent: new Set(),
      }),
    ).toEqual({ send: 100, record: [30, 100] })
  })
})

describe('isAtRisk()', () => {
  it('needs little time left and under 50%', () => {
    const base = { started: true, ended: false }
    expect(isAtRisk({ ...base, pct: 40, elapsedPct: 85 })).toBe(true)
    expect(isAtRisk({ ...base, pct: 60, elapsedPct: 85 })).toBe(false)
    expect(isAtRisk({ ...base, pct: 40, elapsedPct: 70 })).toBe(false)
    expect(isAtRisk({ ...base, pct: 40, elapsedPct: 80 })).toBe(false)
    expect(
      isAtRisk({ started: false, ended: false, pct: 0, elapsedPct: 0 }),
    ).toBe(false)
    expect(
      isAtRisk({ started: true, ended: true, pct: 10, elapsedPct: 100 }),
    ).toBe(false)
  })
})
