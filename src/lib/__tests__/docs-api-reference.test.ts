import { describe, expect, it } from 'vitest'
import {
  API_REFERENCE_TITLE,
  API_V1_REFERENCE_DESCRIPTION,
  API_V1_REFERENCE_TITLE,
  buildApiReferenceHtml,
  SCALAR_INTEGRITY,
  SCALAR_SRC,
} from '@/src/lib/docs/api-reference'
import {
  filterOpenApiGroup,
  listOpenApiGroups,
  slugifyGroup,
  toPublicOpenApi,
} from '@/src/lib/docs/public-openapi'

describe('buildApiReferenceHtml', () => {
  const html = buildApiReferenceHtml({
    nonce: 'abc"<',
    specUrl: '/dev/api/openapi.json',
    canonicalUrl: 'https://steel.test/dev/api',
  })

  it('loads a pinned Scalar bundle with SRI and the request nonce', () => {
    expect(SCALAR_SRC).toMatch(/@scalar\/api-reference@\d+\.\d+\.\d+\//)
    expect(html).toContain(`src="${SCALAR_SRC}"`)
    expect(html).toContain(`integrity="${SCALAR_INTEGRITY}"`)
    // Two scripts, both carrying the escaped nonce.
    expect(html.match(/nonce="abc&quot;&lt;"/g)).toHaveLength(2)
  })

  it('carries the title, canonical and spec url', () => {
    expect(html).toContain(`<title>${API_REFERENCE_TITLE}</title>`)
    expect(html).toContain(
      '<link rel="canonical" href="https://steel.test/dev/api" />',
    )
    expect(html).toContain('"url":"/dev/api/openapi.json"')
  })

  it('lists one source per group, the first as the default', () => {
    const grouped = buildApiReferenceHtml({
      nonce: 'n',
      specUrl: '/dev/api/openapi.json',
      canonicalUrl: 'https://steel.test/dev/api',
      sources: [
        {
          title: 'Conta',
          slug: 'conta',
          url: '/dev/api/openapi.json?group=conta',
        },
        { title: 'CRM', slug: 'crm', url: '/dev/api/openapi.json?group=crm' },
      ],
    })
    expect(grouped).toContain(
      '"sources":[{"title":"Conta","slug":"conta","url":"/dev/api/openapi.json?group=conta","default":true},{"title":"CRM","slug":"crm","url":"/dev/api/openapi.json?group=crm"}]',
    )
    expect(grouped).not.toContain('"url":"/dev/api/openapi.json"')
  })

  it('takes the title and description of another reference (API v1)', () => {
    const v1 = buildApiReferenceHtml({
      nonce: 'n',
      specUrl: '/dev/api/v1/openapi.json',
      canonicalUrl: 'https://steel.test/dev/api/v1',
      title: API_V1_REFERENCE_TITLE,
      description: API_V1_REFERENCE_DESCRIPTION,
    })
    expect(v1).toContain(`<title>${API_V1_REFERENCE_TITLE}</title>`)
    expect(v1).toContain(`content="${API_V1_REFERENCE_DESCRIPTION}"`)
    expect(v1).toContain(`"metaData":{"title":"${API_V1_REFERENCE_TITLE}"}`)
    expect(v1).toContain('"url":"/dev/api/v1/openapi.json"')
  })
})

describe('toPublicOpenApi', () => {
  const spec = {
    openapi: '3.1.0',
    servers: [{ url: 'http://localhost:3001/api' }],
    tags: [{ name: 'CRM · Leads' }, { name: 'Admin · Métricas' }],
    'x-tagGroups': [
      { name: 'CRM', tags: ['CRM · Leads'] },
      { name: 'Admin', tags: ['Admin · Métricas'] },
    ],
    paths: {
      '/crm/leads': { get: { tags: ['CRM · Leads'] } },
      '/workspaces/{id}': { get: {} },
      '/admin/metrics': { get: { tags: ['Admin · Métricas'] } },
      '/admin': { get: { tags: ['Admin · Métricas'] } },
      '/status/collect/core': { post: {} },
      '/administrators': { get: { tags: ['CRM · Leads'] } },
    },
  }

  it('drops the internal routes, their tags and empty tag groups', () => {
    const out = toPublicOpenApi(spec, 'https://steel.test')
    expect(Object.keys(out.paths ?? {})).toEqual([
      '/crm/leads',
      '/workspaces/{id}',
      '/administrators',
    ])
    expect(out.tags).toEqual([{ name: 'CRM · Leads' }])
    expect(out['x-tagGroups']).toEqual([{ name: 'CRM', tags: ['CRM · Leads'] }])
    expect(out.servers).toEqual([
      { url: 'https://steel.test/api', description: 'Steel' },
    ])
    expect(out.openapi).toBe('3.1.0')
  })

  it('points the server at another base path (API v1)', () => {
    expect(
      toPublicOpenApi(spec, 'https://steel.test', '/api/v1').servers,
    ).toEqual([{ url: 'https://steel.test/api/v1', description: 'Steel' }])
  })

  it('tolerates a spec without paths, tags or groups', () => {
    const out = toPublicOpenApi({}, 'https://x.test')
    expect(out).toMatchObject({ paths: {}, tags: [] })
    // An empty `x-tagGroups` makes Scalar hide every operation.
    expect(out).not.toHaveProperty('x-tagGroups')
  })

  it('keeps every operation visible when the spec has no tag groups (API v1)', () => {
    const out = toPublicOpenApi(
      {
        tags: [{ name: 'v1 · CRM' }],
        paths: { '/crm/people': { get: { tags: ['v1 · CRM'] } } },
      },
      'https://x.test',
      '/api/v1',
    )
    expect(out).not.toHaveProperty('x-tagGroups')
    expect(Object.keys(out.paths ?? {})).toEqual(['/crm/people'])
  })
})

describe('filterOpenApiGroup', () => {
  const spec = {
    tags: [{ name: 'CRM · Leads' }, { name: 'Conta' }],
    'x-tagGroups': [
      { name: 'CRM', tags: ['CRM · Leads'] },
      { name: 'Páginas públicas do CRM', tags: ['Conta'] },
    ],
    paths: {
      '/crm/leads': {
        get: {
          tags: ['CRM · Leads'],
          responses: { 200: { $ref: '#/components/responses/Ok' } },
        },
        post: { tags: ['Conta'] },
      },
      '/me': { get: { tags: ['Conta'] } },
    },
    components: {
      responses: {
        Ok: { content: { s: { $ref: '#/components/schemas/Lead' } } },
      },
      schemas: {
        Lead: { properties: { owner: { $ref: '#/components/schemas/Owner' } } },
        Owner: {},
        Unused: {},
      },
      securitySchemes: { bearer: {} },
    },
  }

  it('slugifies group names', () => {
    expect(slugifyGroup('Páginas públicas do CRM')).toBe(
      'paginas-publicas-do-crm',
    )
    expect(slugifyGroup('Legado (Nexo)')).toBe('legado-nexo')
    expect(listOpenApiGroups(spec).map((g) => g.slug)).toEqual([
      'crm',
      'paginas-publicas-do-crm',
    ])
  })

  it('keeps the group paths and operations and prunes components', () => {
    const doc = filterOpenApiGroup(spec, 'crm')
    expect(Object.keys(doc?.paths ?? {})).toEqual(['/crm/leads'])
    expect(Object.keys(doc?.paths?.['/crm/leads'] ?? {})).toEqual(['get'])
    const components = doc?.components as Record<
      string,
      Record<string, unknown>
    >
    expect(Object.keys(components.responses)).toEqual(['Ok'])
    expect(Object.keys(components.schemas).sort()).toEqual(['Lead', 'Owner'])
    expect(components.securitySchemes).toEqual({ bearer: {} })
    expect(doc?.tags).toEqual([{ name: 'CRM · Leads' }])
  })

  it('returns null for an unknown group', () => {
    expect(filterOpenApiGroup(spec, 'nope')).toBeNull()
  })
})
