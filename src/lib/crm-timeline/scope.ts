import { digits, type TimelineDb, uniq } from './sources/shared'
import type { TimelineEntityType, TimelineScope } from './types'

function lower(values: string[]): string[] {
  return uniq(values.map((v) => v.trim().toLowerCase()).filter(Boolean))
}

function phoneIds(values: string[]): string[] {
  return uniq(values.map(digits).filter((v) => v.length >= 8))
}

/**
 * The records a timeline reads from: the entity itself plus what is linked
 * to it (the person a lead became, the leads of a person, the company and
 * lead of a deal) with the e-mails and phones used to match mailing lists,
 * opt-outs and WhatsApp contacts. Null when the entity does not exist in the
 * workspace (the caller answers 404).
 *
 * `CUSTOMER` is the derived customer view (a company or a person with a won
 * deal): callers resolve it to `COMPANY` or `PERSON` first.
 */
export async function resolveScope(
  db: TimelineDb,
  workspaceId: string,
  entityType: TimelineEntityType,
  entityId: string,
): Promise<TimelineScope | null> {
  const base: TimelineScope = {
    workspaceId,
    entityType,
    entityId,
    leadIds: [],
    personIds: [],
    companyIds: [],
    opportunityIds: [],
    emails: [],
    waIds: [],
  }

  if (entityType === 'LEAD') {
    const lead = await db.crmLead.findFirst({
      where: { id: entityId, workspaceId },
      select: {
        id: true,
        emails: true,
        phones: true,
        convertedPersonId: true,
        companyId: true,
      },
    })
    if (!lead) return null
    return {
      ...base,
      leadIds: [lead.id],
      personIds: lead.convertedPersonId ? [lead.convertedPersonId] : [],
      companyIds: lead.companyId ? [lead.companyId] : [],
      emails: lower(lead.emails),
      waIds: phoneIds(lead.phones),
    }
  }

  if (entityType === 'PERSON') {
    const person = await db.crmPerson.findFirst({
      where: { id: entityId, workspaceId },
      select: {
        id: true,
        emails: true,
        phones: true,
        companyId: true,
        convertedFromLeads: { select: { id: true }, take: 20 },
      },
    })
    if (!person) return null
    return {
      ...base,
      personIds: [person.id],
      leadIds: person.convertedFromLeads.map((l) => l.id),
      companyIds: person.companyId ? [person.companyId] : [],
      emails: lower(person.emails),
      waIds: phoneIds(person.phones),
    }
  }

  if (entityType === 'OPPORTUNITY') {
    const opp = await db.crmOpportunity.findFirst({
      where: { id: entityId, workspaceId },
      select: {
        id: true,
        leadId: true,
        companyId: true,
        pointOfContactId: true,
      },
    })
    if (!opp) return null
    return {
      ...base,
      opportunityIds: [opp.id],
      leadIds: opp.leadId ? [opp.leadId] : [],
      companyIds: opp.companyId ? [opp.companyId] : [],
      personIds: opp.pointOfContactId ? [opp.pointOfContactId] : [],
    }
  }

  const company = await db.crmCompany.findFirst({
    where: { id: entityId, workspaceId },
    select: { id: true, emails: true, phones: true },
  })
  if (!company) return null
  return {
    ...base,
    companyIds: [company.id],
    emails: lower(company.emails),
    waIds: phoneIds(company.phones),
  }
}
