import fs from 'node:fs/promises'
import path from 'node:path'
import { buildApiReferenceHtml } from '@/src/lib/docs/api-reference'
import {
  listOpenApiGroups,
  toPublicOpenApi,
} from '@/src/lib/docs/public-openapi'
import { SITE_URL } from '@/src/lib/seo/site'

let groups: ReturnType<typeof listOpenApiGroups> | null = null

async function loadGroups() {
  if (!groups) {
    const raw = await fs.readFile(
      path.join(process.cwd(), 'public', 'openapi.json'),
      'utf-8',
    )
    // Same public copy the openapi.json route serves: groups made only of
    // internal routes (admin-global) must not become a source, or the
    // default one 404s and the page never leaves the loading state.
    groups = listOpenApiGroups(toPublicOpenApi(JSON.parse(raw), SITE_URL))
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
