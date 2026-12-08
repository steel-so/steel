import { describe, expect, it } from 'vitest'
import {
  seedCrmCampaign,
  seedCrmCampaignRecipient,
} from '@/src/__tests__/factories/crm-campaign.factory'
import { seedCrmForm } from '@/src/__tests__/factories/crm-form.factory'
import { seedCrmLead } from '@/src/__tests__/factories/crm-lead.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { defaultHeaders } from '@/src/__tests__/helpers/e2e'
import { BASE_URL } from '@/src/__tests__/setup.e2e'
import { createCampaignLinkToken } from '@/src/lib/crm-campaign/tokens'
import { prisma } from '@/src/lib/prisma'

/**
 * The click redirect also fires the lead-funnel "learn more" trigger. The
 * trigger is fire-and-forget: whatever it does (or fails to do), the visitor
 * is redirected and the click is recorded.
 */
async function seedRecipient(channel: 'EMAIL' | 'WHATSAPP') {
  const [workspace, user] = await Promise.all([seedWorkspace(), seedUser()])
  const form = await seedCrmForm(workspace.id, user.id, {
    status: 'PUBLISHED',
  })
  const campaign = await seedCrmCampaign(workspace.id, user.id, {
    destinationType: 'FORM',
    formId: form.id,
  })
  const lead = await seedCrmLead(workspace.id, user.id, {
    emails: ['ana@exemplo.com'],
  })
  const recipient = await seedCrmCampaignRecipient(campaign, {
    leadId: lead.id,
    email: 'ana@exemplo.com',
    waId: '5511999990000',
    emailSentAt: new Date(Date.now() - 60 * 60_000),
    whatsappSentAt: new Date(Date.now() - 60 * 60_000),
  })
  return {
    form,
    recipient,
    token: createCampaignLinkToken(recipient.id, channel),
  }
}

const click = (token: string) =>
  fetch(`${BASE_URL}/api/crm/campaigns/c/${token}`, {
    headers: defaultHeaders,
    redirect: 'manual',
  })

describe('GET /api/crm/campaigns/c/{token} — learn-more click', () => {
  it('should redirect an e-mail click to the form and record it', async () => {
    const { form, recipient, token } = await seedRecipient('EMAIL')

    const res = await click(token)

    expect(res.status).toBe(302)
    const location = new URL(res.headers.get('location') ?? '')
    expect(location.pathname).toBe(`/f/${form.publicToken}`)
    expect(location.searchParams.get('utm_source')).toBe('email')
    const row = await prisma.crmCampaignRecipient.findUniqueOrThrow({
      where: { id: recipient.id },
    })
    expect(row.emailClickedAt).not.toBeNull()
  })

  it('should redirect a WhatsApp click and record it', async () => {
    const { recipient, token } = await seedRecipient('WHATSAPP')

    const res = await click(token)

    expect(res.status).toBe(302)
    expect(
      new URL(res.headers.get('location') ?? '').searchParams.get('utm_source'),
    ).toBe('whatsapp')
    const row = await prisma.crmCampaignRecipient.findUniqueOrThrow({
      where: { id: recipient.id },
    })
    expect(row.whatsappClickedAt).not.toBeNull()
  })

  it('should still answer 404 for an invalid token', async () => {
    expect((await click('nope.bad')).status).toBe(404)
  })

  it('should not treat the open pixel as a click', async () => {
    const { recipient, token } = await seedRecipient('EMAIL')

    const res = await fetch(`${BASE_URL}/api/crm/campaigns/o/${token}`, {
      headers: defaultHeaders,
    })

    expect(res.status).toBe(200)
    const row = await prisma.crmCampaignRecipient.findUniqueOrThrow({
      where: { id: recipient.id },
    })
    expect(row.emailOpenedAt).not.toBeNull()
    expect(row.emailClickedAt).toBeNull()
  })
})
