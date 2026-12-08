import { describe, expect, it } from 'vitest'
import {
  computeReplies,
  MAX_REPLY_GAP_SECONDS,
  type ThreadMessage,
} from '../crm-reports/sales-performance/replies'

const at = (time: string) => new Date(`2026-12-01T${time}Z`)

function message(
  from: 'LEAD' | 'AGENT',
  time: string,
  extra: Partial<ThreadMessage> = {},
): ThreadMessage {
  return {
    threadId: 't1',
    from,
    at: at(time),
    userId: from === 'AGENT' ? 'u1' : null,
    ...extra,
  }
}

describe('computeReplies', () => {
  it('should time the agent answering the lead and the lead answering the agent', () => {
    const samples = computeReplies([
      message('LEAD', '10:00:00'),
      message('AGENT', '10:02:00'),
      message('LEAD', '10:12:00'),
      message('AGENT', '10:13:00', { userId: 'u2' }),
    ])

    expect(samples).toEqual([
      { threadId: 't1', kind: 'AGENT_REPLY', seconds: 120, userId: 'u1' },
      { threadId: 't1', kind: 'LEAD_REPLY', seconds: 600, userId: null },
      { threadId: 't1', kind: 'AGENT_REPLY', seconds: 60, userId: 'u2' },
    ])
  })

  it('should measure from the first message of a run', () => {
    const samples = computeReplies([
      message('LEAD', '10:00:00'),
      message('LEAD', '10:01:00'),
      message('AGENT', '10:05:00'),
      message('AGENT', '10:06:00'),
      message('LEAD', '10:10:00'),
    ])

    expect(samples.map((sample) => [sample.kind, sample.seconds])).toEqual([
      ['AGENT_REPLY', 300],
      ['LEAD_REPLY', 300],
    ])
  })

  it('should not count a bot as the agent answering, but the lead still answers it', () => {
    const samples = computeReplies([
      message('LEAD', '10:00:00'),
      message('AGENT', '10:00:05', { automated: true, userId: null }),
      message('LEAD', '10:01:00'),
      message('AGENT', '10:30:00'),
    ])

    expect(samples.map((sample) => [sample.kind, sample.seconds])).toEqual([
      ['LEAD_REPLY', 55],
      ['AGENT_REPLY', 1800],
    ])
  })

  it('should order messages that arrive out of order', () => {
    const samples = computeReplies([
      message('AGENT', '10:02:00'),
      message('LEAD', '10:00:00'),
    ])

    expect(samples).toEqual([
      { threadId: 't1', kind: 'AGENT_REPLY', seconds: 120, userId: 'u1' },
    ])
  })

  it('should leave an unanswered message out', () => {
    expect(computeReplies([message('LEAD', '10:00:00')])).toEqual([])
    expect(computeReplies([message('AGENT', '10:00:00')])).toEqual([])
    expect(computeReplies([])).toEqual([])
  })

  it('should ignore silences longer than seven days', () => {
    const samples = computeReplies([
      message('LEAD', '10:00:00'),
      {
        ...message('AGENT', '10:00:00'),
        at: new Date(
          at('10:00:00').getTime() + (MAX_REPLY_GAP_SECONDS + 1) * 1000,
        ),
      },
    ])

    expect(samples).toEqual([])
  })

  it('should keep threads apart', () => {
    const samples = computeReplies([
      message('LEAD', '10:00:00', { threadId: 'a' }),
      message('LEAD', '10:00:00', { threadId: 'b' }),
      message('AGENT', '10:01:00', { threadId: 'b' }),
    ])

    expect(samples).toEqual([
      { threadId: 'b', kind: 'AGENT_REPLY', seconds: 60, userId: 'u1' },
    ])
  })
})
