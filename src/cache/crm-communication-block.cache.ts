import type { CrmCommunicationBlockMatchDTO } from '@/types/crm-communication-block'
import { createKeyedCache } from './_cache'

/**
 * Short-lived answer of one guard lookup. The key carries the workspace
 * version, so a change (add, unblock, auto-block) invalidates every answer
 * of the workspace at once by bumping the version.
 */
export interface CachedBlockAnswer {
  match: CrmCommunicationBlockMatchDTO | null
}

export const CrmCommunicationBlockAnswerCache =
  createKeyedCache<CachedBlockAnswer>({
    prefix: 'crm-comm-block:',
    ttl: 60,
    name: 'crm_communication_block',
  })

const VersionCache = createKeyedCache<{ v: number }>({
  prefix: 'crm-comm-block-ver:',
  ttl: 24 * 60 * 60,
  name: 'crm_communication_block_version',
})

export const CrmCommunicationBlockVersion = {
  async current(workspaceId: string): Promise<number> {
    return (await VersionCache.get(workspaceId))?.v ?? 0
  },

  /** Called on every change of the list of the workspace. */
  async bump(workspaceId: string): Promise<void> {
    await VersionCache.set(workspaceId, { v: Date.now() })
  },
}
