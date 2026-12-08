import { describe, expect, it } from 'vitest'
import {
  authenticatedOwner,
  getJson,
  patchJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { LEAD_ORIGINS } from '@/src/lib/crm-lead-origin'
import { prisma } from '@/src/lib/prisma'

const leadsPath = (workspaceId: string) =>
  `/api/workspaces/${workspaceId}/crm/leads`

describe('lead origin', () => {
  it.each(LEAD_ORIGINS.map((origin, index) => [origin, index] as const))(
    'should accept the origin "%s"',
    async (origin, index) => {
      const { user, workspace } = await authenticatedOwner()

      const res = await postJson(
        leadsPath(workspace.id),
        { name: 'Jane', emails: [`jane${index}@acme.com`], source: origin },
        user.cookie,
      )

      expect(res.status).toBe(201)
      expect((await res.json()).data.source).toBe(origin)
    },
  )

  it('should reject an origin outside the list', async () => {
    const { user, workspace } = await authenticatedOwner()

    const res = await postJson(
      leadsPath(workspace.id),
      { name: 'Jane', emails: ['jane@acme.com'], source: 'Feira de negócios' },
      user.cookie,
    )

    expect(res.status).toBe(422)
    expect((await res.json()).error.code).toBe('VALIDATION_ERROR')
  })

  it('should require an origin', async () => {
    const { user, workspace } = await authenticatedOwner()

    const res = await postJson(
      leadsPath(workspace.id),
      { name: 'Jane', emails: ['jane@acme.com'] },
      user.cookie,
    )

    expect(res.status).toBe(422)
  })

  it('should normalize legacy spellings to the canonical origin', async () => {
    const { user, workspace } = await authenticatedOwner()

    const res = await postJson(
      leadsPath(workspace.id),
      { name: 'Jane', emails: ['jane@acme.com'], source: 'indicacao' },
      user.cookie,
    )

    expect(res.status).toBe(201)
    expect((await res.json()).data.source).toBe('Indicação')
  })

  it('should lock the origin once it is set', async () => {
    const { user, workspace } = await authenticatedOwner()
    const created = await (
      await postJson(
        leadsPath(workspace.id),
        { name: 'Jane', emails: ['jane@acme.com'], source: 'Apollo' },
        user.cookie,
      )
    ).json()
    const path = `${leadsPath(workspace.id)}/${created.data.id}`

    const changed = await patchJson(path, { source: 'Indicação' }, user.cookie)
    expect(changed.status).toBe(409)
    expect((await changed.json()).error.code).toBe('CRM_LEAD_ORIGIN_LOCKED')

    const same = await patchJson(path, { source: 'Apollo' }, user.cookie)
    expect(same.status).toBe(200)

    const stored = await (await getJson(path, user.cookie)).json()
    expect(stored.data.source).toBe('Apollo')
  })
})

describe('lead deduplication', () => {
  const create = (
    workspaceId: string,
    cookie: string,
    body: Record<string, unknown>,
  ) =>
    postJson(
      leadsPath(workspaceId),
      { name: 'Jane', source: 'Cadastro manual', ...body },
      cookie,
    )

  it('should refuse the same e-mail regardless of case', async () => {
    const { user, workspace } = await authenticatedOwner()

    expect(
      (await create(workspace.id, user.cookie, { emails: ['jane@acme.com'] }))
        .status,
    ).toBe(201)
    const again = await create(workspace.id, user.cookie, {
      emails: ['JANE@Acme.com'],
    })

    expect(again.status).toBe(409)
    expect((await again.json()).error.code).toBe('CRM_LEAD_DUPLICATE')
  })

  it('should refuse the same phone with or without the country code', async () => {
    const { user, workspace } = await authenticatedOwner()

    expect(
      (await create(workspace.id, user.cookie, { phones: ['81 99999-0000'] }))
        .status,
    ).toBe(201)
    const again = await create(workspace.id, user.cookie, {
      phones: ['+55 (81) 99999-0000'],
    })

    expect(again.status).toBe(409)
  })

  it('should match on any one of several contacts', async () => {
    const { user, workspace } = await authenticatedOwner()

    await create(workspace.id, user.cookie, {
      emails: ['jane@acme.com'],
      phones: ['81 99999-0000'],
    })
    const again = await create(workspace.id, user.cookie, {
      emails: ['other@acme.com'],
      phones: ['81 99999-0000'],
    })

    expect(again.status).toBe(409)
  })

  it('should refuse a lead whose twin is already closed', async () => {
    const { user, workspace } = await authenticatedOwner()
    const created = await (
      await create(workspace.id, user.cookie, { emails: ['jane@acme.com'] })
    ).json()
    await prisma.crmLead.update({
      where: { id: created.data.id },
      data: { stage: 'CLOSED' },
    })

    const again = await create(workspace.id, user.cookie, {
      emails: ['jane@acme.com'],
    })

    expect(again.status).toBe(409)
  })

  it('should not dedupe across workspaces', async () => {
    const first = await authenticatedOwner()
    const second = await authenticatedOwner()

    await create(first.workspace.id, first.user.cookie, {
      emails: ['jane@acme.com'],
    })
    const other = await create(second.workspace.id, second.user.cookie, {
      emails: ['jane@acme.com'],
    })

    expect(other.status).toBe(201)
  })
})

describe('lead fields', () => {
  it('should store segment, state and website and stamp the capture date', async () => {
    const { user, workspace } = await authenticatedOwner()
    const before = Date.now()

    const res = await postJson(
      leadsPath(workspace.id),
      {
        name: 'Jane',
        emails: ['jane@acme.com'],
        source: 'LinkedIn',
        company: 'Acme',
        jobTitle: 'CTO',
        segment: 'Telecom',
        city: 'Recife',
        state: 'PE',
        website: 'https://acme.com.br',
      },
      user.cookie,
    )

    expect(res.status).toBe(201)
    const { data } = await res.json()
    expect(data).toMatchObject({
      segment: 'Telecom',
      city: 'Recife',
      state: 'PE',
      website: 'https://acme.com.br',
      jobTitle: 'CTO',
      stage: 'RECEIVED',
    })
    expect(new Date(data.capturedAt).getTime()).toBeGreaterThanOrEqual(
      before - 1_000,
    )
    expect(data.capturedAt).toBe(data.createdAt)
  })

  it('should refuse a state longer than the two-letter code', async () => {
    const { user, workspace } = await authenticatedOwner()

    const res = await postJson(
      leadsPath(workspace.id),
      {
        name: 'Jane',
        emails: ['jane@acme.com'],
        source: 'Apollo',
        state: 'Pernambuco',
      },
      user.cookie,
    )

    expect(res.status).toBe(422)
  })
})

describe('several leads for one company', () => {
  it('should keep an independent score, stage and history per lead', async () => {
    const { user, workspace } = await authenticatedOwner()
    await postJson(
      `/api/workspaces/${workspace.id}/crm/lead-scoring-rules`,
      { field: 'jobTitle', operator: 'equals', value: 'CEO', points: 30 },
      user.cookie,
    )
    const company = await (
      await postJson(
        `/api/workspaces/${workspace.id}/crm/companies`,
        { name: 'Acme' },
        user.cookie,
      )
    ).json()
    const make = async (name: string, email: string, jobTitle: string) =>
      (
        await (
          await postJson(
            leadsPath(workspace.id),
            {
              name,
              emails: [email],
              jobTitle,
              source: 'Indicação',
              companyId: company.data.id,
            },
            user.cookie,
          )
        ).json()
      ).data

    const ceo = await make('Ana', 'ana@acme.com', 'CEO')
    const analyst = await make('Bia', 'bia@acme.com', 'Analista')

    expect(ceo.companyId).toBe(company.data.id)
    expect(analyst.companyId).toBe(company.data.id)
    expect(ceo.id).not.toBe(analyst.id)
    expect(ceo.score).toBe(30)
    expect(analyst.score).toBe(0)

    const attempt = await postJson(
      `${leadsPath(workspace.id)}/${ceo.id}/contact-attempts`,
      { contactedWith: 'Ana', channel: 'PHONE', outcome: 'ATTEMPTED' },
      user.cookie,
    )
    expect(attempt.status).toBe(201)

    const all = await (
      await getJson(leadsPath(workspace.id), user.cookie)
    ).json()
    const byName = new Map(
      all.data.map((lead: { name: string }) => [lead.name, lead]),
    )
    expect(byName.get('Ana')).toMatchObject({ stage: 'IN_CONTACT' })
    expect(byName.get('Bia')).toMatchObject({ stage: 'RECEIVED' })
    expect(
      all.data.filter(
        (lead: { companyId: string }) => lead.companyId === company.data.id,
      ),
    ).toHaveLength(2)
  })
})
