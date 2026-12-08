import { describe, expect, it, vi } from 'vitest'
import {
  authenticatedOwner,
  defaultHeaders,
  getJson,
  postJson,
} from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'

async function publishedForm() {
  const { user, workspace } = await authenticatedOwner()
  const created = await (
    await postJson(
      `/api/workspaces/${workspace.id}/crm/forms`,
      {
        name: 'Orçamento',
        action: 'LEAD',
        fields: [
          {
            key: 'nome',
            label: 'Nome',
            type: 'text',
            required: true,
            mapping: { target: 'lead', attribute: 'name' },
          },
          {
            key: 'email',
            label: 'E-mail',
            type: 'email',
            required: true,
            mapping: { target: 'lead', attribute: 'email' },
          },
        ],
      },
      user.cookie,
    )
  ).json()
  await postJson(
    `/api/workspaces/${workspace.id}/crm/forms/${created.data.id}/publish`,
    {},
    user.cookie,
  )
  return { user, workspace, form: created.data }
}

function submit(token: string, values: Record<string, unknown>) {
  return fetch(`${BASE_URL}/api/crm/forms/${token}/submit`, {
    method: 'POST',
    headers: defaultHeaders,
    body: JSON.stringify({ values }),
  })
}

describe('POST /api/crm/forms/{publicToken}/submit — server-side validation', () => {
  it('should answer 422 VALIDATION_ERROR with the field errors and store nothing', async () => {
    const { user, workspace, form } = await publishedForm()

    const res = await submit(form.publicToken, { email: 'nao-e-email' })

    expect(res.status).toBe(422)
    const body = await res.json()
    expect(body.success).toBe(false)
    expect(body.error.code).toBe('VALIDATION_ERROR')
    expect(body.error.details).toEqual([
      {
        code: 'custom',
        path: ['values', 'nome'],
        message: 'Campo obrigatório',
      },
      { code: 'custom', path: ['values', 'email'], message: 'E-mail inválido' },
    ])

    const submissions = await getJson(
      `/api/workspaces/${workspace.id}/crm/forms/${form.id}/submissions`,
      user.cookie,
    )
    expect((await submissions.json()).data).toHaveLength(0)
  })

  it('should accept a valid submission', async () => {
    const { form } = await publishedForm()

    const res = await submit(form.publicToken, {
      nome: 'Carlos Lima',
      email: 'carlos@empresa.com.br',
    })

    expect(res.status).toBe(201)
  })

  it('should capture the submission as a single lead with the form origin', async () => {
    const { user, workspace, form } = await publishedForm()
    const values = { nome: 'Carlos Lima', email: 'Carlos@Empresa.com.br' }

    expect((await submit(form.publicToken, values)).status).toBe(201)
    expect(
      (
        await submit(form.publicToken, {
          ...values,
          email: 'carlos@empresa.com.br',
        })
      ).status,
    ).toBe(201)

    const leads = await vi.waitFor(
      async () => {
        const body = await (
          await getJson(
            `/api/workspaces/${workspace.id}/crm/leads`,
            user.cookie,
          )
        ).json()
        expect(body.data[0].stage).toBe('QUALIFIED')
        return body
      },
      { timeout: 15_000, interval: 300 },
    )
    expect(leads.data).toHaveLength(1)
    expect(leads.data[0]).toMatchObject({
      name: 'Carlos Lima',
      emails: ['Carlos@Empresa.com.br'],
      source: 'Formulário do site',
    })
    expect(leads.data[0].capturedAt).toBeTruthy()

    const submissions = await (
      await getJson(
        `/api/workspaces/${workspace.id}/crm/forms/${form.id}/submissions`,
        user.cookie,
      )
    ).json()
    expect(submissions.data).toHaveLength(2)
  })

  it('should keep answering 201 and store the lead of a form CTA (learn-more hook)', async () => {
    const { user, workspace, form } = await publishedForm()

    const res = await submit(form.publicToken, {
      nome: 'Marina Souza',
      email: 'marina@empresa.com.br',
    })

    expect(res.status).toBe(201)
    const body = await res.json()
    expect(body.data.createdLeadId).toBeTruthy()
    const leads = await getJson(
      `/api/workspaces/${workspace.id}/crm/leads`,
      user.cookie,
    )
    expect(JSON.stringify((await leads.json()).data)).toContain(
      'marina@empresa.com.br',
    )
  })
})
