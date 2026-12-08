import type { Browser } from 'playwright-core'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { launchBrowser, signedInContext } from '@/src/__tests__/helpers/browser'
import { authenticatedOwner, postJson } from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'
import {
  CRM_WORKFLOW_TRIGGER_REGISTRY,
  SYSTEM_TRIGGER_LABELS,
} from '@/src/lib/crm-workflow/triggers'

let browser: Browser

beforeAll(async () => {
  browser = await launchBrowser()
}, 60_000)

afterAll(async () => {
  await browser?.close()
})

const FAMILY_GROUP_LABEL = {
  message: 'Automação: Mensagens',
  engagement: 'Automação: Engajamento',
  sales: 'Automação: Vendas',
  monitoring: 'Automação: Prazos e acompanhamento',
} as const

// One trigger per family, covering all four groups of the picker.
const PICKS = [
  { id: 'message-read', family: 'message' },
  { id: 'link-clicked', family: 'engagement' },
  { id: 'proposal-accepted', family: 'sales' },
  { id: 'contract-expiring', family: 'monitoring' },
] as const

describe('Workflow trigger picker (browser)', () => {
  it.each(PICKS)(
    'should pick $id from the "$family" group and show its trigger panel',
    async ({ id, family }) => {
      const { user, workspace } = await authenticatedOwner()
      const workflow = (
        await (
          await postJson(
            `/api/workspaces/${workspace.id}/crm/workflows`,
            { name: `Gatilho ${id}` },
            user.cookie,
          )
        ).json()
      ).data
      const entry = CRM_WORKFLOW_TRIGGER_REGISTRY.find((e) => e.id === id)
      expect(entry).toBeDefined()
      const label =
        SYSTEM_TRIGGER_LABELS[id as keyof typeof SYSTEM_TRIGGER_LABELS]

      const context = await signedInContext(browser, user.cookie)
      try {
        const page = await context.newPage()
        page.setDefaultTimeout(30_000)
        await page.goto(
          `${BASE_URL}/${workspace.slug}/crm/workflows/${workflow.id}`,
          { waitUntil: 'load' },
        )

        await page.getByRole('button', { name: 'Adicionar etapa' }).click()
        await page.getByText(FAMILY_GROUP_LABEL[family]).waitFor()
        await page.getByRole('menuitem', { name: label }).click()

        await page
          .getByText(entry?.description ?? '')
          .first()
          .waitFor()
        for (const field of entry?.configFields ?? []) {
          await page.getByLabel(field.label).first().waitFor()
        }
      } finally {
        await context.close()
      }
    },
    90_000,
  )
})
