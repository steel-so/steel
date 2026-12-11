import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import {
  REACT_SHELL_TIME_SCRIPT,
  REACT_SHELL_TIME_SCRIPT_CSP_HASH,
} from '../csp-react-shell'

const require = createRequire(import.meta.url)

describe('React shell-time marker allowed by CSP hash', () => {
  it('the hash is the sha256 of the exact script text', () => {
    const digest = createHash('sha256')
      .update(REACT_SHELL_TIME_SCRIPT)
      .digest('base64')
    expect(REACT_SHELL_TIME_SCRIPT_CSP_HASH).toBe(`'sha256-${digest}'`)
  })

  it('the installed react-dom still emits that exact text', () => {
    const file = require.resolve('react-dom/server.node')
    const dir = file.slice(0, file.lastIndexOf('/'))
    const server = readFileSync(
      `${dir}/cjs/react-dom-server.node.production.js`,
      'utf8',
    )
    expect(server).toContain(REACT_SHELL_TIME_SCRIPT)
  })
})
