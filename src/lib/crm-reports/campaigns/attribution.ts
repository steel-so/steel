/**
 * Campaign attribution rule of the campaigns report: FIRST TOUCH within a
 * window of N days.
 *
 * - A touch is a message actually sent to a contact by a campaign (the first
 *   send of its recipient row) or a conversion recorded on the campaign's
 *   destination. Touches of every campaign of the workspace compete, so a
 *   contact reached by two campaigns belongs to the one that reached it first
 *   (ties go to the lowest campaign id, so the result never flips).
 * - A contact is a lead or, when it never became one, a person; a person
 *   converted from a lead and that lead are the same contact.
 * - The contact (lead) belongs to the first-touch campaign; an opportunity
 *   belongs to it when it was created between the touch and `windowDays`
 *   later; sales, losses, revenue and proposals follow their opportunity.
 *   A lead closed without an opportunity counts when its closing falls in the
 *   same window.
 *
 * Everything that decides who gets credit lives in this file.
 */

export const ATTRIBUTION_WINDOW_DAYS = 90

const DAY_MS = 24 * 60 * 60 * 1000

export interface Touch {
  campaignId: string
  subject: string
  at: Date
}

/** `lead:<id>` or `person:<id>`; null for a row that identifies nobody. */
export function subjectKey(
  leadId: string | null | undefined,
  personId: string | null | undefined,
  personToLead: ReadonlyMap<string, string>,
): string | null {
  if (leadId) return `lead:${leadId}`
  if (personId) {
    const convertedFrom = personToLead.get(personId)
    return convertedFrom ? `lead:${convertedFrom}` : `person:${personId}`
  }
  return null
}

/** Earliest touch of each subject. */
export function firstTouches(touches: readonly Touch[]): Map<string, Touch> {
  const first = new Map<string, Touch>()
  for (const touch of touches) {
    const current = first.get(touch.subject)
    const earlier =
      !current ||
      touch.at.getTime() < current.at.getTime() ||
      (touch.at.getTime() === current.at.getTime() &&
        touch.campaignId < current.campaignId)
    if (earlier) first.set(touch.subject, touch)
  }
  return first
}

export function inAttributionWindow(
  touchAt: Date,
  eventAt: Date | null | undefined,
  windowDays: number = ATTRIBUTION_WINDOW_DAYS,
): boolean {
  if (!eventAt) return false
  const delta = eventAt.getTime() - touchAt.getTime()
  return delta >= 0 && delta <= windowDays * DAY_MS
}

/** Campaign credited with an event (opportunity creation, sale) of a subject. */
export function attributeEvent(
  subject: string | null,
  eventAt: Date | null | undefined,
  first: ReadonlyMap<string, Touch>,
  windowDays: number = ATTRIBUTION_WINDOW_DAYS,
): string | null {
  if (!subject) return null
  const touch = first.get(subject)
  if (!touch) return null
  return inAttributionWindow(touch.at, eventAt, windowDays)
    ? touch.campaignId
    : null
}
