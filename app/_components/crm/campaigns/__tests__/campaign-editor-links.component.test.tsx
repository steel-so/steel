import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import {
  campaignReturnHref,
  type EmailEditorData,
  EmailEditorDataProvider,
} from '@/app/_components/crm/email-editor/editor-data'
import { createTemplateMetaStore } from '@/app/_components/crm/email-editor/template-meta'
import { UseInCampaignButton } from '@/app/_components/crm/email-editor/use-in-campaign-button'

import { notify } from '@/lib/notify'

import { DEFAULT_EMAIL_BRAND } from '@/src/lib/canvas-email/theme'

vi.mock('@/lib/notify', () => ({
  notify: { success: vi.fn(), error: vi.fn() },
}))
const router = vi.hoisted(() => ({ push: vi.fn() }))
const params = vi.hoisted(() => ({
  value: { 'workspace-slug': 'acme' } as Record<string, string> | null,
}))
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useParams: () => params.value,
}))

function editorData(overrides?: Partial<EmailEditorData>): EmailEditorData {
  return {
    workspaceId: 'ws',
    slug: 'acme',
    templateId: 'tpl9',
    products: [],
    productsLoading: false,
    brand: DEFAULT_EMAIL_BRAND,
    meta: createTemplateMetaStore({ name: 'A', subject: 'B' }),
    flushMeta: async () => true,
    flushDocument: async () => true,
    applyTemplate: () => {},
    returnTo: '/acme/crm/campaigns/c1?passo=2',
    ...overrides,
  }
}

describe('campaignReturnHref()', () => {
  it('should add the template to the wizard URL', () => {
    expect(campaignReturnHref('/acme/crm/campaigns/c1?passo=2', 't1')).toBe(
      '/acme/crm/campaigns/c1?passo=2&emailTemplate=t1',
    )
    expect(campaignReturnHref('/acme/crm/campaigns/c1', 't1')).toBe(
      '/acme/crm/campaigns/c1?emailTemplate=t1',
    )
  })
})

describe('UseInCampaignButton', () => {
  it('should save and go back to the wizard with the template', async () => {
    const flushDocument = vi.fn(async () => true)
    render(
      <EmailEditorDataProvider value={editorData({ flushDocument })}>
        <UseInCampaignButton />
      </EmailEditorDataProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Usar na campanha' }))
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith(
        '/acme/crm/campaigns/c1?passo=2&emailTemplate=tpl9',
      ),
    )
    expect(flushDocument).toHaveBeenCalled()
  })

  it('should stay when saving fails and hide outside a campaign', async () => {
    router.push.mockClear()
    const { unmount } = render(
      <EmailEditorDataProvider
        value={editorData({ flushMeta: async () => false })}
      >
        <UseInCampaignButton />
      </EmailEditorDataProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Usar na campanha' }))
    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(router.push).not.toHaveBeenCalled()
    unmount()

    render(
      <EmailEditorDataProvider value={editorData({ returnTo: null })}>
        <UseInCampaignButton />
      </EmailEditorDataProvider>,
    )
    expect(
      screen.queryByRole('button', { name: 'Usar na campanha' }),
    ).toBeNull()
  })
})
