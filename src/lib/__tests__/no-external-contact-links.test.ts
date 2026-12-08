import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Calls and chats start inside the platform (ADR: contact buttons). A `tel:`
 * or WhatsApp link in the app sends the user to another program, skips the
 * conversation, the call history and the CRM timeline, and ignores the block
 * list. Use `CallButton` and `WhatsAppButton` (app/_components/contact-actions)
 * instead of adding an entry here.
 *
 * The allowlist is only for content the platform *produces for other people*
 * (public sites, e-mails, documents, link-in-bio pages) or *sanitizes* (what a
 * user typed as a link), where a `tel:` or `wa.me` link is the product.
 */

const FORBIDDEN = [
  { name: 'tel: link', pattern: /(^|[^A-Za-z0-9_])tel:/i },
  { name: 'wa.me link', pattern: /(^|[^A-Za-z0-9_.])wa\.me(\/|\b)/i },
  { name: 'api.whatsapp.com link', pattern: /api\.whatsapp\.com/i },
  { name: 'web.whatsapp.com link', pattern: /web\.whatsapp\.com/i },
  { name: 'whatsapp:// scheme', pattern: /whatsapp:\/\//i },
]

/** Path prefix (or exact file) -> why a link there is not a contact button. */
const ALLOWED: Record<string, string> = {
  'src/lib/canvas/values.ts': 'link values of user-built canvas content',
  'src/lib/canvas-site/': 'public sites built by workspaces',
  'src/lib/canvas-email/': 'e-mails built by workspaces',
  'src/lib/canvas-document/': 'documents and proposals sent to customers',
  'src/lib/document-ai/outline-wire.ts': 'sanitizer of AI-written links',
  'src/lib/bio-link/destination.ts': 'link-in-bio pages (public product)',
  'src/lib/servicedesk/html.ts': 'sanitizer of rich text (allowed schemes)',
  'src/lib/crm-cadence/tracking.ts': 'comment: links that are not tracked',
  'src/lib/tracked-link-token.ts': 'comment: links that are never tracked',
  'src/schemas/crm-email-builder.schema.ts':
    'links typed in the e-mail builder',
  'app/_components/canvas/': 'canvas editor link field',
  'app/_components/crm/email-builder/link-field.tsx':
    'e-mail builder help text',
  'app/_components/crm/google/google-request-review-dialog.tsx':
    'share text for a review request: no contact, the user picks the chat',
}

const ROOTS = ['app', 'src']
const EXTENSIONS = ['.ts', '.tsx', '.mdx']
const SKIPPED_DIRS = new Set(['node_modules', '.next', '__tests__'])

function sourceFiles(dir: string, files: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) {
        sourceFiles(join(dir, entry.name), files)
      }
    } else if (
      EXTENSIONS.some((ext) => entry.name.endsWith(ext)) &&
      !/\.(test|spec)\./.test(entry.name)
    ) {
      files.push(join(dir, entry.name))
    }
  }
  return files
}

const root = process.cwd()
const files = ROOTS.flatMap((dir) => sourceFiles(join(root, dir)))
  .map((file) => relative(root, file))
  .map((file) => file.split(sep).join('/'))

const isAllowed = (file: string) =>
  Object.keys(ALLOWED).some((entry) =>
    entry.endsWith('/') ? file.startsWith(entry) : file === entry,
  )

const offences = (file: string) => {
  const text = readFileSync(join(root, file), 'utf8')
  return FORBIDDEN.filter(({ pattern }) => pattern.test(text)).map(
    ({ name }) => name,
  )
}

describe('contact links stay inside the platform', () => {
  it('scans the app and src sources', () => {
    expect(files.length).toBeGreaterThan(500)
  })

  it('has no tel: or WhatsApp link outside the allowlist', () => {
    const found = files
      .filter((file) => !isAllowed(file))
      .flatMap((file) => offences(file).map((name) => `${file}: ${name}`))
    expect(
      found,
      'use CallButton / WhatsAppButton (app/_components/contact-actions) instead of an external link',
    ).toEqual([])
  })

  it('only allowlists paths that exist and still need it', () => {
    const stale = Object.keys(ALLOWED).filter((entry) => {
      const matching = files.filter((file) =>
        entry.endsWith('/') ? file.startsWith(entry) : file === entry,
      )
      return (
        matching.length === 0 ||
        matching.every((file) => offences(file).length === 0)
      )
    })
    expect(stale, 'remove the entry: nothing there needs it anymore').toEqual(
      [],
    )
  })

  it('flags the links it is meant to catch', () => {
    const samples = [
      '<a href={`tel:$\u007Bphone}`}>',
      "window.open('https://wa.me/5511988887777')",
      'https://api.whatsapp.com/send?phone=1',
      'https://web.whatsapp.com/',
      "location.href = 'whatsapp://send'",
    ]
    for (const sample of samples) {
      expect(
        FORBIDDEN.some(({ pattern }) => pattern.test(sample)),
        sample,
      ).toBe(true)
    }
    for (const fine of ['hotel: 5', 'const intel = 1', 'whatsapp.message']) {
      expect(
        FORBIDDEN.some(({ pattern }) => pattern.test(fine)),
        fine,
      ).toBe(false)
    }
  })
})
