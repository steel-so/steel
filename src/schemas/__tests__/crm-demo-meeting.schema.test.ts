import { describe, expect, it } from 'vitest'
import {
  CreateCrmDemoMeetingSchema,
  ListCrmDemoMeetingsSchema,
  UpdateCrmDemoMeetingSchema,
} from '../crm-demo-meeting.schema'

describe('CreateCrmDemoMeetingSchema', () => {
  it('defaults to an online demo without attendees', () => {
    const dto = CreateCrmDemoMeetingSchema.parse({
      startsAt: '2026-12-20T14:00:00Z',
    })
    expect(dto.format).toBe('ONLINE')
    expect(dto.attendees).toEqual([])
    expect(dto.startsAt).toBeInstanceOf(Date)
    expect(dto.endsAt).toBeUndefined()
  })

  it('requires a start and valid attendee e-mails', () => {
    expect(CreateCrmDemoMeetingSchema.safeParse({}).success).toBe(false)
    expect(
      CreateCrmDemoMeetingSchema.safeParse({
        startsAt: '2026-12-20T14:00:00Z',
        attendees: ['not-an-email'],
      }).success,
    ).toBe(false)
  })

  it('rejects an end before the start', () => {
    expect(
      CreateCrmDemoMeetingSchema.safeParse({
        startsAt: '2026-12-20T14:00:00Z',
        endsAt: '2026-12-20T13:00:00Z',
      }).success,
    ).toBe(false)
  })
})

describe('UpdateCrmDemoMeetingSchema', () => {
  it('parses reschedule, cancel and complete', () => {
    expect(
      UpdateCrmDemoMeetingSchema.parse({
        action: 'reschedule',
        startsAt: '2026-12-21T14:00:00Z',
      }).action,
    ).toBe('reschedule')
    expect(UpdateCrmDemoMeetingSchema.parse({ action: 'cancel' }).action).toBe(
      'cancel',
    )
    expect(
      UpdateCrmDemoMeetingSchema.parse({ action: 'complete' }).action,
    ).toBe('complete')
  })

  it('requires a start to reschedule and rejects unknown actions', () => {
    expect(
      UpdateCrmDemoMeetingSchema.safeParse({ action: 'reschedule' }).success,
    ).toBe(false)
    expect(
      UpdateCrmDemoMeetingSchema.safeParse({ action: 'drop' }).success,
    ).toBe(false)
  })
})

describe('ListCrmDemoMeetingsSchema', () => {
  it('accepts optional filters', () => {
    expect(
      ListCrmDemoMeetingsSchema.parse({ leadId: 'l1', status: 'SCHEDULED' }),
    ).toEqual({ leadId: 'l1', status: 'SCHEDULED' })
    expect(ListCrmDemoMeetingsSchema.safeParse({ status: 'X' }).success).toBe(
      false,
    )
  })
})

describe('UpdateCrmDemoMeetingSchema reschedule end', () => {
  it('should accept a reschedule without an end and reject an end before the start', () => {
    expect(
      UpdateCrmDemoMeetingSchema.safeParse({
        action: 'reschedule',
        startsAt: '2026-12-20T14:00:00Z',
      }).success,
    ).toBe(true)
    expect(
      UpdateCrmDemoMeetingSchema.safeParse({
        action: 'reschedule',
        startsAt: '2026-12-20T14:00:00Z',
        endsAt: '2026-12-20T13:00:00Z',
      }).success,
    ).toBe(false)
    expect(
      UpdateCrmDemoMeetingSchema.safeParse({
        action: 'reschedule',
        startsAt: '2026-12-20T14:00:00Z',
        endsAt: '2026-12-20T15:00:00Z',
      }).success,
    ).toBe(true)
  })
})
