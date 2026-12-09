import { afterAll, afterEach, beforeEach } from 'vitest'
import { prisma } from '@/src/lib/prisma'
import { ensureRedisConnected, redis } from '@/src/lib/redis'

export const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:3001'

// Rate-limit counters live in Redis under the rl:* prefixes and are NOT cleared
// by the table truncation below. The dedicated rate-limit spec deliberately
// trips the per-IP auth block, after which every later sign-up from the same IP
// (all of them, in CI) gets 429. Reset the counters before each test so the
// suite is independent of order and timing.
beforeEach(async () => {
  await ensureRedisConnected()
  const keys = await redis.keys('rl:*')
  if (keys.length > 0) await redis.del(keys)
})

const TRUNCATE_ATTEMPTS = 6

function isDeadlock(error: unknown): boolean {
  return /40P01|deadlock detected/i.test(String(error))
}

// The app under test keeps writing from background work (audit, cache,
// timeline) while the tables are truncated; Postgres then picks the truncate
// as the deadlock victim. The victim is rolled back whole, so retrying is safe.
afterEach(async () => {
  for (let attempt = 1; ; attempt++) {
    try {
      await prisma.$executeRawUnsafe(`
        TRUNCATE TABLE
          sessions, accounts, verifications,
          subscriptions, memberships, workspaces,
          consent_events, users,
          incident_updates, incidents,
          health_checks, component_dailies,
          backups, admin_audit_logs, admin_operations
        CASCADE
      `)
      return
    } catch (error) {
      if (!isDeadlock(error) || attempt >= TRUNCATE_ATTEMPTS) throw error
      await new Promise((resolve) => setTimeout(resolve, 150 * attempt))
    }
  }
})

afterAll(async () => {
  await prisma.$disconnect()
  if (redis.isOpen) await redis.quit()
})
