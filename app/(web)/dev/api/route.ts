import fs from 'node:fs/promises'
import path from 'node:path'
import { buildApiReferenceHtml } from '@/src/lib/docs/api-reference'
import { listOpenApiGroups } from '@/src/lib/docs/public-openapi'
import { SITE_URL } from '@/src/lib/seo/site'

let groups: ReturnType<typeof listOpenApiGroups> | null = null

async function loadGroups() {
  if (!groups) {
    const raw = await fs.readFile(
      path.join(process.cwd(), 'public', 'openapi.json'),
      'utf-8',
    )
    groups = listOpenApiGroups(JSON.parse(raw))
  }
  return groups
}

// Scalar renders the reference in the browser, one tag group at a time (the
// whole spec is ~5 MB). The proxy puts the request's CSP nonce on `x-nonce`;
// both script tags need it to run.
export async function GET(request: Request) {
  const html = buildApiReferenceHtml({
    nonce: request.headers.get('x-nonce') ?? '',
    specUrl: '/dev/api/openapi.json',
    sources: (await loadGroups()).map((group) => ({
      title: group.name,
      slug: group.slug,
      url: `/dev/api/openapi.json?group=${group.slug}`,
    })),
    canonicalUrl: `${SITE_URL}/dev/api`,
  })
  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  })
}
