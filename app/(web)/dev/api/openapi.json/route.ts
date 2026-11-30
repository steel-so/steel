import fs from 'node:fs/promises'
import path from 'node:path'
import {
  filterOpenApiGroup,
  toPublicOpenApi,
} from '@/src/lib/docs/public-openapi'
import { SITE_URL } from '@/src/lib/seo/site'

let cached: string | null = null
const groups = new Map<string, string>()

// The generated spec without the admin-only routes (see toPublicOpenApi).
// Read once per process: the file only changes with a deploy. `?group=<slug>`
// returns one tag group on its own, which is what the reference page loads
// (the whole document takes Scalar ~20 s to mount).
export async function GET(request: Request) {
  if (!cached) {
    const raw = await fs.readFile(
      path.join(process.cwd(), 'public', 'openapi.json'),
      'utf-8',
    )
    cached = JSON.stringify(toPublicOpenApi(JSON.parse(raw), SITE_URL))
  }

  let body = cached
  const slug = new URL(request.url).searchParams.get('group')
  if (slug) {
    let grouped = groups.get(slug)
    if (grouped === undefined) {
      const document = filterOpenApiGroup(JSON.parse(cached), slug)
      if (!document) {
        return new Response(JSON.stringify({ error: 'Grupo não encontrado' }), {
          status: 404,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        })
      }
      grouped = JSON.stringify(document)
      groups.set(slug, grouped)
    }
    body = grouped
  }

  return new Response(body, {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
    },
  })
}
