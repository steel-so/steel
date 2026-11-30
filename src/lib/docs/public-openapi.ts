/**
 * The public copy of the API reference (`/dev/api`). The generated spec
 * (`public/openapi.json`) documents every route, including the global admin
 * panel and the internal status collectors, which are operated by Stratus
 * and are of no use to a customer integrating with Steel. Those are dropped,
 * and the servers list (local + homologação) is replaced by this site.
 */

interface OpenApiDocument {
  servers?: { url: string; description?: string }[]
  tags?: { name: string }[]
  'x-tagGroups'?: { name: string; tags: string[] }[]
  paths?: Record<string, Record<string, { tags?: string[] }>>
  components?: unknown
  [key: string]: unknown
}

/** Path prefixes (relative to `/api`) that stay out of the public copy. */
export const INTERNAL_PATH_PREFIXES = ['/admin', '/status/collect'] as const

const isInternal = (route: string) =>
  INTERNAL_PATH_PREFIXES.some(
    (prefix) => route === prefix || route.startsWith(`${prefix}/`),
  )

export function toPublicOpenApi(
  spec: OpenApiDocument,
  siteUrl: string,
  /** Base path of the document's paths (`/api/v1` for the public API v1). */
  basePath = '/api',
): OpenApiDocument {
  const paths = Object.fromEntries(
    Object.entries(spec.paths ?? {}).filter(([route]) => !isInternal(route)),
  )

  const usedTags = new Set<string>()
  for (const operations of Object.values(paths)) {
    for (const operation of Object.values(operations)) {
      for (const tag of operation.tags ?? []) usedTags.add(tag)
    }
  }

  const tags = (spec.tags ?? []).filter((tag) => usedTags.has(tag.name))
  const tagGroups = (spec['x-tagGroups'] ?? [])
    .map((group) => ({
      ...group,
      tags: group.tags.filter((tag) => usedTags.has(tag)),
    }))
    .filter((group) => group.tags.length > 0)

  return {
    ...spec,
    servers: [{ url: `${siteUrl}${basePath}`, description: 'Steel' }],
    tags,
    // Scalar lists no operation when `x-tagGroups` is present but empty, so
    // the key only exists when there is a group to show.
    ...(tagGroups.length > 0 ? { 'x-tagGroups': tagGroups } : {}),
    paths,
  }
}

/* ------------------------------------------------------------------ */
/* One document per tag group                                          */
/* ------------------------------------------------------------------ */

/**
 * The whole public spec is ~5 MB: Scalar needs ~20 s to mount it. The
 * reference loads one tag group at a time instead (`?group=<slug>`), each a
 * self-contained document with only the components its paths reach.
 */

export interface OpenApiGroup {
  slug: string
  name: string
}

export const slugifyGroup = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

export function listOpenApiGroups(spec: OpenApiDocument): OpenApiGroup[] {
  return (spec['x-tagGroups'] ?? []).map((group) => ({
    slug: slugifyGroup(group.name),
    name: group.name,
  }))
}

const POOLED_COMPONENTS = [
  'schemas',
  'parameters',
  'responses',
  'requestBodies',
  'headers',
  'examples',
] as const

const REF = /#\/components\/([A-Za-z]+)\/([^"]+)/g

/** `#/components/<kind>/<name>` references inside `value`, as `kind/name`. */
function collectRefs(value: unknown): Set<string> {
  const found = new Set<string>()
  for (const match of JSON.stringify(value).matchAll(REF)) {
    found.add(`${match[1]}/${match[2].replace(/~1/g, '/').replace(/~0/g, '~')}`)
  }
  return found
}

/**
 * The document of one tag group, or `null` for an unknown slug. Keeps the
 * group's tags and paths, drops operations of other groups from shared paths
 * and prunes `components` to what is still referenced (transitively).
 */
export function filterOpenApiGroup(
  spec: OpenApiDocument,
  slug: string,
): OpenApiDocument | null {
  const group = (spec['x-tagGroups'] ?? []).find(
    (candidate) => slugifyGroup(candidate.name) === slug,
  )
  if (!group) return null
  const tags = new Set(group.tags)

  const paths: NonNullable<OpenApiDocument['paths']> = {}
  for (const [route, item] of Object.entries(spec.paths ?? {})) {
    const kept = Object.fromEntries(
      Object.entries(item).filter(([, operation]) =>
        (operation?.tags ?? []).some((tag) => tags.has(tag)),
      ),
    )
    if (Object.keys(kept).length > 0) paths[route] = kept
  }

  const components = (spec.components ?? {}) as Record<
    string,
    Record<string, unknown>
  >
  const needed = collectRefs(paths)
  const queue = [...needed]
  while (queue.length > 0) {
    const [kind, ...rest] = (queue.pop() as string).split('/')
    const target = components[kind]?.[rest.join('/')]
    if (target === undefined) continue
    for (const ref of collectRefs(target)) {
      if (!needed.has(ref)) {
        needed.add(ref)
        queue.push(ref)
      }
    }
  }

  const pruned: Record<string, unknown> = { ...components }
  for (const kind of POOLED_COMPONENTS) {
    if (!components[kind]) continue
    pruned[kind] = Object.fromEntries(
      Object.entries(components[kind]).filter(([name]) =>
        needed.has(`${kind}/${name}`),
      ),
    )
  }

  return {
    ...spec,
    tags: (spec.tags ?? []).filter((tag) => tags.has(tag.name)),
    'x-tagGroups': [group],
    paths,
    components: pruned,
  }
}
