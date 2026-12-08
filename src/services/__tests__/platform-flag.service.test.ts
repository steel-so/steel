import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('../authz', () => ({ assertMember: vi.fn() }))
vi.mock('@/src/lib/platform-flags', () => ({ getActiveFlagKeys: vi.fn() }))

import { getActiveFlagKeys } from '@/src/lib/platform-flags'
import { assertMember } from '../authz'
import { PlatformFlagService } from '../platform-flag.service'

describe('PlatformFlagService.listActiveForMember', () => {
  beforeEach(() => vi.clearAllMocks())

  it('rejects non members', async () => {
    vi.mocked(assertMember).mockResolvedValue(err(forbidden('no')))
    expectErr(
      await PlatformFlagService.listActiveForMember('u', 'w'),
      'FORBIDDEN',
    )
    expect(getActiveFlagKeys).not.toHaveBeenCalled()
  })

  it('propagates a flag lookup failure', async () => {
    vi.mocked(assertMember).mockResolvedValue(ok({} as never))
    vi.mocked(getActiveFlagKeys).mockResolvedValue(err(databaseError('x')))
    expectErr(
      await PlatformFlagService.listActiveForMember('u', 'w'),
      'DATABASE_ERROR',
    )
  })

  it('returns the active keys', async () => {
    vi.mocked(assertMember).mockResolvedValue(ok({} as never))
    vi.mocked(getActiveFlagKeys).mockResolvedValue(ok(['a', 'b']))
    expect(
      expectOk(await PlatformFlagService.listActiveForMember('u', 'w')),
    ).toEqual(['a', 'b'])
    expect(getActiveFlagKeys).toHaveBeenCalledWith('w')
  })
})
