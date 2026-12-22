import { describe, expect, it } from 'vitest'
import { campaignStartedAt } from '@/src/lib/ai/campaign/draft-focus'

const row = (role: 'USER' | 'ASSISTANT', calls: string[] | null, at: string) =>
  ({
    role,
    toolCalls: calls ? calls.map((name) => ({ name })) : null,
    createdAt: new Date(at),
  }) as never

describe('campaignStartedAt()', () => {
  it('should be undefined when the chat never opened the card or saved a draft', () => {
    expect(
      campaignStartedAt([
        row('USER', null, '2026-12-22T15:00:00Z'),
        row('ASSISTANT', ['crm_list_leads'], '2026-12-22T15:01:00Z'),
      ]),
    ).toBeUndefined()
  })

  it('should return the first card or save-draft call of the chat', () => {
    expect(
      campaignStartedAt([
        row('ASSISTANT', ['crm_campaign_save_draft'], '2026-12-22T15:10:00Z'),
        row('ASSISTANT', ['crm_campaign_open_wizard'], '2026-12-22T15:05:00Z'),
      ]),
    ).toEqual(new Date('2026-12-22T15:05:00Z'))
  })

  it('should ignore tool calls that are not from the assistant', () => {
    expect(
      campaignStartedAt([
        row('USER', ['crm_campaign_open_wizard'], '2026-12-22T15:05:00Z'),
      ]),
    ).toBeUndefined()
  })
})
