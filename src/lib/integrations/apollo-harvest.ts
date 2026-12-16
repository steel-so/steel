import 'server-only'
import { APOLLO_ACTIVE_HARVEST_ENABLED } from '@/lib/env/server'

/**
 * Active keyword harvest (enriching a SAMPLE of people just to learn the
 * keywords of their companies) spends Apollo credits, so it stays behind
 * `APOLLO_ACTIVE_HARVEST_ENABLED` (off by default). Nothing calls Apollo for
 * it yet: the flag only reserves the extension point. The continuous harvest
 * (keywords already present in the paid import answer) needs no flag.
 */
export function isApolloActiveHarvestEnabled(): boolean {
  return APOLLO_ACTIVE_HARVEST_ENABLED === 'true'
}
