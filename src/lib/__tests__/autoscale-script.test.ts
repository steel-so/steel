import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

/** scripts/autoscale.sh: the scaling policy and what a deploy leaves on. */

const SCRIPT = resolve('scripts/autoscale.sh')
let dir: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'autoscale-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

function bash(code: string, input = '') {
  return execFileSync(
    'bash',
    ['-c', `source "${SCRIPT}"; cd "$DEPLOY_DIR"; ${code}`],
    {
      input,
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        DEPLOY_DIR: dir,
        NGINX_DIR: join(dir, 'nginx'),
      } as unknown as NodeJS.ProcessEnv,
    },
  )
}

const defaults = {
  min_replicas: 1,
  max_replicas: 3,
  up_cpu: 60,
  up_seconds: 60,
  down_cpu: 20,
  down_seconds: 900,
  min_free_mb: 1536,
  free_mb: 4000,
  forced: '',
  now: 10_000,
  elapsed: 60,
  hot_since: 0,
  idle_since: 0,
}

/** Replicas as "<state> <cpu %>", in order: steel-app, steel-app-2, ... */
function decide(replicas: string[], overrides: Partial<typeof defaults> = {}) {
  const vars = Object.entries({ ...defaults, ...overrides })
    .map(([name, value]) => `${name}='${value}'`)
    .join('; ')
  const rows = replicas.map((replica, i) => {
    const [state, cpu] = replica.split(' ')
    const name = i === 0 ? 'steel-app' : `steel-app-${i + 1}`
    return `${name} ${state} ${cpu ? Number(cpu) * 10 : '-'}\n`
  })
  const [action, service, hot, idle, reason] = bash(
    `${vars}; decide`,
    rows.join(''),
  ).split('|')
  return { action, service, hot: Number(hot), idle: Number(idle), reason }
}

function installNginxRules() {
  mkdirSync(join(dir, 'nginx/conf.d'), { recursive: true })
  mkdirSync(join(dir, 'nginx/snippets'), { recursive: true })
  execFileSync('cp', [
    resolve('infra/nginx/steel-upstream.conf'),
    join(dir, 'nginx/conf.d'),
  ])
  execFileSync('cp', [
    resolve('infra/nginx/steel-locations.conf'),
    join(dir, 'nginx/snippets'),
  ])
}

describe('scale up', () => {
  it('starts the next replica after a minute over the limit', () => {
    expect(decide(['healthy 75', 'stopped', 'stopped'])).toMatchObject({
      action: 'start',
      service: 'steel-app-2',
    })
  })

  it('waits while the minute is not complete', () => {
    expect(decide(['healthy 75', 'stopped'], { elapsed: 30 })).toMatchObject({
      action: 'hold',
      reason: 'busy',
      hot: 9970,
    })
  })

  it('averages the healthy replicas', () => {
    expect(decide(['healthy 90', 'healthy 20', 'stopped']).action).toBe('hold')
    expect(decide(['healthy 90', 'healthy 40', 'stopped'])).toMatchObject({
      action: 'start',
      service: 'steel-app-3',
    })
  })

  it('never starts one when RAM is low', () => {
    expect(decide(['healthy 95', 'stopped'], { free_mb: 1000 })).toMatchObject({
      action: 'hold',
      reason: 'low-memory',
    })
  })

  it('stops at the maximum', () => {
    expect(
      decide(['healthy 95', 'healthy 95', 'stopped'], { max_replicas: 2 }),
    ).toMatchObject({ action: 'hold', reason: 'at-maximum' })
  })

  it('waits for a starting replica, then for its first full sample', () => {
    expect(decide(['healthy 95', 'starting', 'stopped'])).toMatchObject({
      action: 'hold',
      reason: 'starting',
    })
    expect(decide(['healthy 95', 'healthy', 'stopped'])).toMatchObject({
      action: 'hold',
      reason: 'measuring',
    })
  })

  it('does not count an unhealthy replica towards the minimum', () => {
    expect(decide(['broken', 'stopped', 'stopped'])).toMatchObject({
      action: 'start',
      service: 'steel-app-2',
    })
  })
})

describe('scale down', () => {
  const idle = { idle_since: 10_000 - 900 }

  it('stops one replica, the last, after 15 idle minutes', () => {
    expect(decide(['healthy 5', 'healthy 5', 'healthy 5'], idle)).toMatchObject(
      {
        action: 'stop',
        service: 'steel-app-3',
        idle: 0,
      },
    )
  })

  it('waits before 15 minutes and starts over when the load comes back', () => {
    const almost = { idle_since: 10_000 - 600 }
    expect(decide(['healthy 5', 'healthy 5'], almost)).toMatchObject({
      action: 'hold',
      idle: 9400,
    })
    expect(decide(['healthy 30', 'healthy 30'], almost)).toMatchObject({
      action: 'hold',
      idle: 0,
    })
  })

  it('keeps the minimum', () => {
    expect(decide(['healthy 1', 'stopped'], idle).action).toBe('hold')
    expect(
      decide(['healthy 1', 'healthy 1', 'stopped'], {
        ...idle,
        min_replicas: 2,
      }).action,
    ).toBe('hold')
  })

  it('stops an unhealthy replica before a healthy one', () => {
    expect(decide(['healthy 5', 'broken', 'healthy 5'], idle)).toMatchObject({
      action: 'stop',
      service: 'steel-app-2',
    })
  })
})

describe('manual control', () => {
  it('does nothing while the first replica is stopped on purpose', () => {
    expect(decide(['stopped', 'healthy 95', 'stopped'])).toMatchObject({
      action: 'hold',
      reason: 'paused',
    })
  })

  it('moves to the forced number, whatever the load', () => {
    expect(decide(['healthy 1', 'stopped'], { forced: '2' })).toMatchObject({
      action: 'start',
      service: 'steel-app-2',
    })
    expect(decide(['healthy 95', 'healthy 95'], { forced: '1' })).toMatchObject(
      { action: 'stop', service: 'steel-app-2' },
    )
  })
})

describe('settings', () => {
  const limits = () =>
    bash('load_settings; echo "$min_replicas $max_replicas"').trim()

  it('reads the limits of the server from .env', () => {
    installNginxRules()
    expect(limits()).toBe('2 3')
    writeFileSync(join(dir, '.env'), 'STEEL_REPLICAS_MIN=1\n')
    expect(limits()).toBe('1 3')
  })

  it('keeps every replica on until the nginx rules are installed', () => {
    writeFileSync(join(dir, '.env'), 'STEEL_REPLICAS_MIN=1\n')
    expect(limits()).toBe('3 3')
  })
})

describe('deploy', () => {
  it('leaves on what the load asked for, within the limits', () => {
    installNginxRules()
    writeFileSync(join(dir, '.env'), 'STEEL_REPLICAS_MIN=1\n')
    const wanted = (states: string[]) =>
      bash(
        `list_replicas() { printf '%s\\n' ${states.map((s, i) => `'app-${i} id ${s} 1'`).join(' ')}; }; wanted_replicas`,
      )
    expect(wanted(['healthy', 'stopped', 'stopped'])).toBe('1')
    expect(wanted(['healthy', 'healthy', 'stopped'])).toBe('2')
    expect(wanted(['stopped', 'stopped', 'stopped'])).toBe('1')
  })

  it('holds the lock, so a tick does nothing meanwhile', () => {
    const output = bash(
      `take_lock 0; bash "${SCRIPT}" tick 9>&-; echo "exit $?"`,
    )
    expect(output).toBe('exit 0\n')
  })
})
