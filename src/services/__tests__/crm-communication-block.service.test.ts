import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeCrmCommunicationBlock } from '@/src/__tests__/factories/crm-communication-block.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import {
  CrmCommunicationBlockAnswerCache,
  CrmCommunicationBlockVersion,
} from '@/src/cache/crm-communication-block.cache'
import { err, ok } from '@/src/lib/result'
import { CrmCommunicationBlockRepository } from '@/src/repositories/crm-communication-block.repository'
import {
  CrmCommunicationBlockService,
  resolveBlockMatch,
} from '../crm-communication-block.service'

const WS = 'ws-1'
const NOW = new Date('2026-12-10T12:00:00Z')
const NO_LEGACY = { emails: new Set<string>(), waIds: new Set<string>() }

const repo = vi.mocked(CrmCommunicationBlockRepository)
const answers = vi.mocked(CrmCommunicationBlockAnswerCache)
const version = vi.mocked(CrmCommunicationBlockVersion)

const dbFailure = err({ code: 'DATABASE_ERROR', message: 'boom' } as const)

beforeEach(() => {
  vi.clearAllMocks()
  repo.findActiveMatches.mockResolvedValue(ok([]))
  repo.findLegacyEmailOptOuts.mockResolvedValue(ok([]))
  repo.findLegacyWhatsAppOptOuts.mockResolvedValue(ok([]))
  repo.closeExpired.mockResolvedValue(ok(0))
  answers.get.mockResolvedValue(null)
  version.current.mockResolvedValue(0)
})

describe('resolveBlockMatch', () => {
  it('matches an exact e-mail and reports the reason', () => {
    const block = createFakeCrmCommunicationBlock({
      value: 'a@b.com',
      reason: 'LEGAL_REQUEST',
    })
    expect(
      resolveBlockMatch({ email: 'A@B.com' }, 'EMAIL', [block], NO_LEGACY, NOW),
    ).toEqual({
      origin: 'blocklist',
      blockId: block.id,
      kind: 'EMAIL',
      value: 'a@b.com',
      reason: 'LEGAL_REQUEST',
    })
  })

  it('matches a whole domain', () => {
    const block = createFakeCrmCommunicationBlock({
      kind: 'DOMAIN',
      value: 'concorrente.com',
      reason: 'COMPETITOR',
    })
    const match = resolveBlockMatch(
      { email: 'qualquer@concorrente.com' },
      'EMAIL',
      [block],
      NO_LEGACY,
      NOW,
    )
    expect(match?.reason).toBe('COMPETITOR')
  })

  it('prefers the exact address over its domain', () => {
    const domain = createFakeCrmCommunicationBlock({
      kind: 'DOMAIN',
      value: 'b.com',
      reason: 'COMPETITOR',
    })
    const exact = createFakeCrmCommunicationBlock({
      value: 'a@b.com',
      reason: 'COMPLAINT',
    })
    const match = resolveBlockMatch(
      { email: 'a@b.com' },
      'EMAIL',
      [domain, exact],
      NO_LEGACY,
      NOW,
    )
    expect(match?.reason).toBe('COMPLAINT')
  })

  it('prefers a list block over a legacy opt-out', () => {
    const block = createFakeCrmCommunicationBlock({
      value: 'a@b.com',
      reason: 'DO_NOT_CONTACT',
    })
    const match = resolveBlockMatch(
      { email: 'a@b.com' },
      'EMAIL',
      [block],
      { emails: new Set(['a@b.com']), waIds: new Set() },
      NOW,
    )
    expect(match?.origin).toBe('blocklist')
  })

  it('honors the legacy e-mail opt-out as OPT_OUT', () => {
    expect(
      resolveBlockMatch(
        { email: 'a@b.com' },
        'EMAIL',
        [],
        { emails: new Set(['a@b.com']), waIds: new Set() },
        NOW,
      ),
    ).toMatchObject({
      origin: 'legacy_opt_out',
      blockId: null,
      reason: 'OPT_OUT',
    })
  })

  it('matches a phone typed with or without 55 and the ninth digit', () => {
    const block = createFakeCrmCommunicationBlock({
      kind: 'PHONE',
      value: '5511999990000',
    })
    for (const phone of ['+55 11 99999-0000', '11999990000', '1199990000']) {
      expect(
        resolveBlockMatch({ phone }, 'WHATSAPP', [block], NO_LEGACY, NOW),
      ).not.toBeNull()
    }
    expect(
      resolveBlockMatch(
        { phone: '11888880000' },
        'WHATSAPP',
        [block],
        NO_LEGACY,
        NOW,
      ),
    ).toBeNull()
  })

  it('honors the legacy WhatsApp opt-out through the number variants', () => {
    const match = resolveBlockMatch(
      { phone: '(11) 99999-0000' },
      'WHATSAPP',
      [],
      { emails: new Set(), waIds: new Set(['5511999990000']) },
      NOW,
    )
    expect(match).toMatchObject({ origin: 'legacy_opt_out', reason: 'OPT_OUT' })
  })

  it('does not apply an e-mail opt-out to WhatsApp, nor the reverse', () => {
    const legacy = {
      emails: new Set(['a@b.com']),
      waIds: new Set(['5511999990000']),
    }
    expect(
      resolveBlockMatch(
        { email: 'a@b.com', phone: '11999990000' },
        'WHATSAPP',
        [],
        { ...legacy, waIds: new Set() },
        NOW,
      ),
    ).toBeNull()
    expect(
      resolveBlockMatch(
        { email: 'a@b.com', phone: '11999990000' },
        'EMAIL',
        [],
        { ...legacy, emails: new Set() },
        NOW,
      ),
    ).toBeNull()
  })

  it('respects the channel scope', () => {
    const block = createFakeCrmCommunicationBlock({
      value: 'a@b.com',
      channelScope: 'EMAIL',
    })
    expect(
      resolveBlockMatch({ email: 'a@b.com' }, 'EMAIL', [block], NO_LEGACY, NOW),
    ).not.toBeNull()
    expect(
      resolveBlockMatch(
        { email: 'a@b.com', phone: '11999990000' },
        'WHATSAPP',
        [block],
        NO_LEGACY,
        NOW,
      ),
    ).toBeNull()
  })

  it('lets an all-channel e-mail block stop WhatsApp for the same contact', () => {
    const block = createFakeCrmCommunicationBlock({
      value: 'a@b.com',
      channelScope: 'ALL',
    })
    expect(
      resolveBlockMatch(
        { email: 'a@b.com', phone: '11999990000' },
        'WHATSAPP',
        [block],
        NO_LEGACY,
        NOW,
      ),
    ).not.toBeNull()
  })

  it('ignores expired and removed blocks', () => {
    const expired = createFakeCrmCommunicationBlock({
      value: 'a@b.com',
      expiresAt: new Date('2026-12-09T00:00:00Z'),
    })
    const removed = createFakeCrmCommunicationBlock({
      value: 'a@b.com',
      removedAt: new Date('2026-12-05T00:00:00Z'),
    })
    expect(
      resolveBlockMatch(
        { email: 'a@b.com' },
        'EMAIL',
        [expired, removed],
        NO_LEGACY,
        NOW,
      ),
    ).toBeNull()
  })

  it('still blocks before the expiry date', () => {
    const block = createFakeCrmCommunicationBlock({
      value: 'a@b.com',
      expiresAt: new Date('2026-12-11T00:00:00Z'),
    })
    expect(
      resolveBlockMatch({ email: 'a@b.com' }, 'EMAIL', [block], NO_LEGACY, NOW),
    ).not.toBeNull()
  })
})

describe('CrmCommunicationBlockService.isBlocked', () => {
  it('answers null without touching the database when there is nothing to check', async () => {
    const result = await CrmCommunicationBlockService.isBlocked(WS, {
      email: 'invalido',
      phone: null,
      channel: 'EMAIL',
    })
    expect(expectOk(result)).toBeNull()
    expect(repo.findActiveMatches).not.toHaveBeenCalled()
  })

  it('returns the match and caches the answer', async () => {
    const block = createFakeCrmCommunicationBlock({
      value: 'a@b.com',
      reason: 'COMPLAINT',
    })
    repo.findActiveMatches.mockResolvedValueOnce(ok([block]))
    const result = await CrmCommunicationBlockService.isBlocked(WS, {
      email: 'A@b.com',
      channel: 'EMAIL',
    })
    expect(expectOk(result)).toMatchObject({ reason: 'COMPLAINT' })
    expect(answers.set).toHaveBeenCalledTimes(1)
    expect(answers.set.mock.calls[0][0]).toContain(`${WS}:0:EMAIL`)
  })

  it('serves a cached answer without querying', async () => {
    const match = {
      origin: 'blocklist' as const,
      blockId: 'b1',
      kind: 'EMAIL' as const,
      value: 'a@b.com',
      reason: 'MANUAL' as const,
    }
    answers.get.mockResolvedValueOnce({ match })
    const result = await CrmCommunicationBlockService.isBlocked(WS, {
      email: 'a@b.com',
      channel: 'EMAIL',
    })
    expect(expectOk(result)).toEqual(match)
    expect(repo.findActiveMatches).not.toHaveBeenCalled()
  })

  it('keys the cache by the workspace version', async () => {
    version.current.mockResolvedValue(1234)
    await CrmCommunicationBlockService.isBlocked(WS, {
      email: 'a@b.com',
      channel: 'EMAIL',
    })
    expect(answers.get.mock.calls[0][0]).toContain(`${WS}:1234:`)
  })

  it('reads the legacy e-mail opt-outs unless asked not to', async () => {
    repo.findLegacyEmailOptOuts.mockResolvedValueOnce(ok(['a@b.com']))
    const legacy = await CrmCommunicationBlockService.isBlocked(WS, {
      email: 'a@b.com',
      channel: 'EMAIL',
    })
    expect(expectOk(legacy)).toMatchObject({ reason: 'OPT_OUT' })

    vi.clearAllMocks()
    const skipped = await CrmCommunicationBlockService.isBlocked(WS, {
      email: 'a@b.com',
      channel: 'EMAIL',
      legacyOptOut: false,
    })
    expect(expectOk(skipped)).toBeNull()
    expect(repo.findLegacyEmailOptOuts).not.toHaveBeenCalled()
  })

  it('looks for the number variants in one query', async () => {
    await CrmCommunicationBlockService.isBlocked(WS, {
      phone: '11999990000',
      channel: 'WHATSAPP',
    })
    expect(repo.findActiveMatches).toHaveBeenCalledTimes(1)
    const lookup = repo.findActiveMatches.mock.calls[0][1]
    expect(lookup.phones).toEqual(
      expect.arrayContaining(['5511999990000', '11999990000']),
    )
    expect(lookup.emails).toEqual([])
  })

  it('propagates a database failure', async () => {
    repo.findActiveMatches.mockResolvedValueOnce(dbFailure)
    const result = await CrmCommunicationBlockService.isBlocked(WS, {
      email: 'a@b.com',
      channel: 'EMAIL',
    })
    expect(result.ok).toBe(false)
    expect(answers.set).not.toHaveBeenCalled()
  })
})

describe('CrmCommunicationBlockService.filterBlocked', () => {
  it('resolves a whole audience with one list query and one opt-out query', async () => {
    const items = Array.from({ length: 50 }, (_, index) => ({
      key: `k${index}`,
      email: `user${index}@acme${index % 5}.com`,
    }))
    repo.findActiveMatches.mockResolvedValueOnce(
      ok([
        createFakeCrmCommunicationBlock({
          value: 'user3@acme3.com',
          reason: 'COMPLAINT',
        }),
        createFakeCrmCommunicationBlock({
          kind: 'DOMAIN',
          value: 'acme0.com',
          reason: 'COMPETITOR',
        }),
      ]),
    )
    repo.findLegacyEmailOptOuts.mockResolvedValueOnce(ok(['user7@acme2.com']))

    const blocked = expectOk(
      await CrmCommunicationBlockService.filterBlocked(WS, items, {
        channel: 'EMAIL',
      }),
    )

    expect(repo.findActiveMatches).toHaveBeenCalledTimes(1)
    expect(repo.findLegacyEmailOptOuts).toHaveBeenCalledTimes(1)
    const lookup = repo.findActiveMatches.mock.calls[0][1]
    expect(lookup.emails).toHaveLength(50)
    expect(lookup.domains.sort()).toEqual([
      'acme0.com',
      'acme1.com',
      'acme2.com',
      'acme3.com',
      'acme4.com',
    ])
    expect(blocked.get('k3')?.reason).toBe('COMPLAINT')
    expect(blocked.get('k7')?.reason).toBe('OPT_OUT')
    expect(blocked.get('k0')?.reason).toBe('COMPETITOR')
    expect(blocked.has('k1')).toBe(false)
    expect(blocked.size).toBe(1 + 1 + 10)
  })

  it('splits only very large audiences into chunks', async () => {
    const items = Array.from({ length: 4500 }, (_, index) => ({
      key: `k${index}`,
      email: `user${index}@acme.com`,
    }))
    await CrmCommunicationBlockService.filterBlocked(WS, items, {
      channel: 'EMAIL',
      legacyOptOut: false,
    })
    expect(repo.findActiveMatches).toHaveBeenCalledTimes(3)
  })

  it('does not query anything for an empty audience', async () => {
    const blocked = expectOk(
      await CrmCommunicationBlockService.filterBlocked(WS, [], {
        channel: 'WHATSAPP',
      }),
    )
    expect(blocked.size).toBe(0)
    expect(repo.findActiveMatches).not.toHaveBeenCalled()
  })

  it('fails when the list cannot be read', async () => {
    repo.findActiveMatches.mockResolvedValueOnce(dbFailure)
    const result = await CrmCommunicationBlockService.filterBlocked(
      WS,
      [{ key: 'a', email: 'a@b.com' }],
      { channel: 'EMAIL' },
    )
    expect(result.ok).toBe(false)
  })
})

describe('CrmCommunicationBlockService.assertNotBlocked', () => {
  it('refuses with the pt-BR message', async () => {
    repo.findActiveMatches.mockResolvedValueOnce(
      ok([
        createFakeCrmCommunicationBlock({
          kind: 'PHONE',
          value: '5511999990000',
        }),
      ]),
    )
    const result = await CrmCommunicationBlockService.assertNotBlocked(WS, {
      phone: '11999990000',
      channel: 'WHATSAPP',
    })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.error.code).toBe('CRM_COMMUNICATION_BLOCKED')
      expect(result.error.message).toBe('Contato na lista de bloqueio')
    }
  })

  it('lets a free contact through and ignores legacy opt-outs by default', async () => {
    repo.findLegacyWhatsAppOptOuts.mockResolvedValue(ok(['5511999990000']))
    const result = await CrmCommunicationBlockService.assertNotBlocked(WS, {
      phone: '11999990000',
      channel: 'WHATSAPP',
    })
    expect(result.ok).toBe(true)
    expect(repo.findLegacyWhatsAppOptOuts).not.toHaveBeenCalled()
  })

  it('fails closed when the lookup fails', async () => {
    repo.findActiveMatches.mockResolvedValueOnce(dbFailure)
    const result = await CrmCommunicationBlockService.assertNotBlocked(WS, {
      email: 'a@b.com',
      channel: 'EMAIL',
    })
    expect(result.ok).toBe(false)
  })
})

describe('CrmCommunicationBlockService.autoBlock', () => {
  it('records an AUTO e-mail block and invalidates the cache', async () => {
    repo.create.mockResolvedValueOnce(
      ok(createFakeCrmCommunicationBlock({ value: 'a@b.com' })),
    )
    await CrmCommunicationBlockService.autoBlock(WS, {
      email: ' A@B.com ',
      reason: 'HARD_BOUNCE',
    })
    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId: WS,
        kind: 'EMAIL',
        value: 'a@b.com',
        channelScope: 'EMAIL',
        reason: 'HARD_BOUNCE',
        source: 'AUTO',
        createdById: null,
      }),
    )
    expect(version.bump).toHaveBeenCalledWith(WS)
  })

  it('does not invalidate when the block already existed', async () => {
    repo.create.mockResolvedValueOnce(ok(null))
    await CrmCommunicationBlockService.autoBlock(WS, {
      email: 'a@b.com',
      reason: 'COMPLAINT',
    })
    expect(version.bump).not.toHaveBeenCalled()
  })

  it('ignores an invalid address', async () => {
    await CrmCommunicationBlockService.autoBlock(WS, {
      email: 'nope',
      reason: 'COMPLAINT',
    })
    expect(repo.create).not.toHaveBeenCalled()
  })

  it('never throws into the webhook that called it', async () => {
    repo.closeExpired.mockRejectedValueOnce(new Error('db down'))
    await expect(
      CrmCommunicationBlockService.autoBlock(WS, {
        email: 'a@b.com',
        reason: 'HARD_BOUNCE',
      }),
    ).resolves.toBeUndefined()
  })
})

describe('CrmCommunicationBlockService.indexForAudience', () => {
  it('returns the blocked e-mails and waIds per channel, without legacy opt-outs', async () => {
    repo.findActiveMatches.mockImplementation(async (_ws, lookup) =>
      ok([
        ...(lookup.emails.includes('a@x.com')
          ? [createFakeCrmCommunicationBlock({ value: 'a@x.com' })]
          : []),
        ...(lookup.phones.includes('5511999990002')
          ? [
              createFakeCrmCommunicationBlock({
                kind: 'PHONE',
                value: '5511999990002',
              }),
            ]
          : []),
      ]),
    )
    const index = expectOk(
      await CrmCommunicationBlockService.indexForAudience(
        WS,
        [
          { email: 'a@x.com', phone: '11999990001' },
          { email: 'b@x.com', phone: '11999990002' },
        ],
        { email: true, whatsapp: true },
      ),
    )
    expect([...index.emails]).toEqual(['a@x.com'])
    expect([...index.waIds]).toEqual(['5511999990002'])
    expect(repo.findLegacyEmailOptOuts).not.toHaveBeenCalled()
    expect(repo.findLegacyWhatsAppOptOuts).not.toHaveBeenCalled()
  })

  it('skips a channel that is off', async () => {
    const index = expectOk(
      await CrmCommunicationBlockService.indexForAudience(
        WS,
        [{ email: 'a@x.com', phone: '11999990001' }],
        { email: false, whatsapp: false },
      ),
    )
    expect(index.emails.size + index.waIds.size).toBe(0)
    expect(repo.findActiveMatches).not.toHaveBeenCalled()
  })
})
