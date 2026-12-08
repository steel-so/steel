import type {
  CrmEmailCampaign,
  CrmEmailCampaignRecipient,
  CrmEmailOptOut,
  CrmEmailTemplate,
  CrmMailingList,
  CrmMailingListMember,
} from '@prisma/client'
import type {
  CrmEmailCampaignDTO,
  CrmEmailCampaignRecipientDTO,
  CrmEmailOptOutDTO,
  CrmEmailTemplateDTO,
  CrmMailingListDTO,
  CrmMailingListMemberDTO,
} from '@/types/crm-email-marketing'

export function toCrmEmailTemplateDTO(
  template: CrmEmailTemplate,
): CrmEmailTemplateDTO {
  return {
    id: template.id,
    name: template.name,
    subject: template.subject,
    contentHtml: template.contentHtml,
    contentJson: template.contentJson,
    templateId: template.templateId,
    templateProps: template.templateProps as Record<string, string> | null,
    kind: template.kind,
    builderDocument:
      template.builderDocument as CrmEmailTemplateDTO['builderDocument'],
    contentText: template.contentText,
    workspaceId: template.workspaceId,
    createdById: template.createdById,
    updatedById: template.updatedById,
    createdAt: template.createdAt.toISOString(),
    updatedAt: template.updatedAt.toISOString(),
  }
}

export function toCrmEmailCampaignDTO(
  campaign: CrmEmailCampaign & {
    _count?: { recipients: number }
    recipients?: { status: string }[]
  },
): CrmEmailCampaignDTO {
  return {
    id: campaign.id,
    subject: campaign.subject,
    contentHtml: campaign.contentHtml,
    contentJson: campaign.contentJson,
    fromAddress: campaign.fromAddress,
    status: campaign.status,
    recipientScope: campaign.recipientScope,
    recipientCount: campaign._count?.recipients ?? 0,
    sentCount:
      campaign.recipients?.filter((r) => r.status === 'SENT').length ?? 0,
    failedCount:
      campaign.recipients?.filter((r) => r.status === 'FAILED').length ?? 0,
    skippedCount:
      campaign.recipients?.filter((r) => r.status === 'SKIPPED').length ?? 0,
    scheduledAt: campaign.scheduledAt
      ? campaign.scheduledAt.toISOString()
      : null,
    sentAt: campaign.sentAt ? campaign.sentAt.toISOString() : null,
    templateId: campaign.templateId,
    campaignLink: campaign.campaignLink,
    workspaceId: campaign.workspaceId,
    createdById: campaign.createdById,
    createdAt: campaign.createdAt.toISOString(),
    updatedAt: campaign.updatedAt.toISOString(),
  }
}

export function toCrmEmailCampaignRecipientDTO(
  recipient: CrmEmailCampaignRecipient,
): CrmEmailCampaignRecipientDTO {
  return {
    id: recipient.id,
    campaignId: recipient.campaignId,
    personId: recipient.personId,
    email: recipient.email,
    name: recipient.name,
    status: recipient.status,
    providerMessageId: recipient.providerMessageId,
    errorMessage: recipient.errorMessage,
    sentAt: recipient.sentAt ? recipient.sentAt.toISOString() : null,
    createdAt: recipient.createdAt.toISOString(),
  }
}

export function toCrmMailingListDTO(
  list: CrmMailingList & { _count?: { members: number } },
): CrmMailingListDTO {
  return {
    id: list.id,
    name: list.name,
    description: list.description,
    rating: list.rating,
    archivedAt: list.archivedAt?.toISOString() ?? null,
    memberCount: list._count?.members ?? 0,
    workspaceId: list.workspaceId,
    createdById: list.createdById,
    createdAt: list.createdAt.toISOString(),
    updatedAt: list.updatedAt.toISOString(),
  }
}

export function toCrmMailingListMemberDTO(
  member: CrmMailingListMember,
  stats: { campaignsSent: number; campaignsRead: number } = {
    campaignsSent: 0,
    campaignsRead: 0,
  },
): CrmMailingListMemberDTO {
  return {
    id: member.id,
    mailingListId: member.mailingListId,
    email: member.email,
    phone: member.phone,
    name: member.name,
    personId: member.personId,
    leadId: member.leadId,
    status: member.status,
    company: member.company,
    city: member.city,
    state: member.state,
    origin: member.origin,
    temperature: member.temperature,
    leadStage: member.leadStage,
    createdAt: member.createdAt.toISOString(),
    campaignsSent: stats.campaignsSent,
    campaignsRead: stats.campaignsRead,
  }
}

export function toCrmEmailOptOutDTO(optOut: CrmEmailOptOut): CrmEmailOptOutDTO {
  return {
    id: optOut.id,
    email: optOut.email,
    personId: optOut.personId,
    campaignId: optOut.campaignId,
    source: optOut.source,
    createdAt: optOut.createdAt.toISOString(),
  }
}
