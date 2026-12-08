import { describe, expect, it } from 'vitest'
import {
  CreateCrmTaskSchema,
  ListCrmTasksSchema,
  ReorderCrmTasksSchema,
  UpdateCrmTaskSchema,
} from '../crm-task.schema'

describe('CreateCrmTaskSchema', () => {
  it('should default status to TODO', () => {
    const result = CreateCrmTaskSchema.safeParse({ title: 'Ligar pro cliente' })
    expect(result.success).toBe(true)
    expect(result.data?.status).toBe('TODO')
  })

  it('should reject when title is missing', () => {
    expect(CreateCrmTaskSchema.safeParse({}).success).toBe(false)
  })

  it('should coerce dueDate to a Date', () => {
    const result = CreateCrmTaskSchema.safeParse({
      title: 'Ligar',
      dueDate: '2026-08-01',
    })
    expect(result.data?.dueDate).toBeInstanceOf(Date)
  })
})

describe('UpdateCrmTaskSchema', () => {
  it('should leave status undefined when omitted', () => {
    const result = UpdateCrmTaskSchema.safeParse({ title: 'Novo título' })
    expect(result.data?.status).toBeUndefined()
  })

  it('should accept null for clearable relation fields', () => {
    const result = UpdateCrmTaskSchema.safeParse({
      assigneeId: null,
      companyId: null,
      personId: null,
      opportunityId: null,
    })
    expect(result.success).toBe(true)
  })
})

describe('ListCrmTasksSchema', () => {
  it('should accept optional filters', () => {
    expect(
      ListCrmTasksSchema.safeParse({ companyId: 'c1', status: 'DONE' }).success,
    ).toBe(true)
  })
})

describe('ReorderCrmTasksSchema', () => {
  it('should require a non-empty orderedIds', () => {
    expect(ReorderCrmTasksSchema.safeParse({ orderedIds: [] }).success).toBe(
      false,
    )
  })

  it('should accept a valid orderedIds list', () => {
    expect(
      ReorderCrmTasksSchema.safeParse({ orderedIds: ['a', 'b'] }).success,
    ).toBe(true)
  })
})

describe('UpdateCrmTaskSchema — clearing optional fields', () => {
  it.each(['body', 'dueDate'])('should accept null to clear %s', (field) => {
    const result = UpdateCrmTaskSchema.safeParse({ [field]: null })
    expect(result.success).toBe(true)
    expect((result.data as Record<string, unknown>)[field]).toBeNull()
  })

  it.each(['body'])('should normalize an emptied %s to null', (field) => {
    const result = UpdateCrmTaskSchema.safeParse({ [field]: '  ' })
    expect(result.success).toBe(true)
    expect((result.data as Record<string, unknown>)[field]).toBeNull()
  })

  it('should leave omitted optional fields undefined', () => {
    const result = UpdateCrmTaskSchema.safeParse({})
    expect(result.success).toBe(true)
    expect(result.data).not.toHaveProperty('body')
  })
})

describe('follow-up fields', () => {
  it('accepts leadId and a follow-up kind on create', () => {
    const result = CreateCrmTaskSchema.safeParse({
      title: 'Retomar',
      leadId: 'l1',
      kind: 'FOLLOW_UP',
      dueDate: '2026-12-10T12:00:00Z',
    })
    expect(result.success).toBe(true)
    expect(result.data?.kind).toBe('FOLLOW_UP')
    expect(result.data?.leadId).toBe('l1')
  })

  it('leaves the kind undefined when omitted and rejects unknown kinds', () => {
    expect(CreateCrmTaskSchema.parse({ title: 'x' }).kind).toBeUndefined()
    expect(
      CreateCrmTaskSchema.safeParse({ title: 'x', kind: 'CALL' }).success,
    ).toBe(false)
  })

  it('allows unlinking the lead on update', () => {
    expect(UpdateCrmTaskSchema.parse({ leadId: null }).leadId).toBeNull()
  })

  it('parses the overdue and kind list filters', () => {
    const parsed = ListCrmTasksSchema.parse({
      kind: 'FOLLOW_UP',
      overdue: 'true',
      leadId: 'l1',
    })
    expect(parsed).toEqual({ kind: 'FOLLOW_UP', overdue: true, leadId: 'l1' })
    expect(ListCrmTasksSchema.parse({}).overdue).toBeUndefined()
  })
})
