import { describe, expect, it } from 'vitest'
import { EMPTY_SEGMENT_DEFINITION } from '@/src/schemas/crm-segment.schema'
import {
  parseStoredSegmentDefinition,
  toCrmSegmentDTO,
} from '../crm-segment.mapper'

const date = new Date('2026-01-02T03:04:05.000Z')

describe('parseStoredSegmentDefinition', () => {
  it('treats a null definition as the valid empty one', () => {
    expect(
      parseStoredSegmentDefinition({
        definition: null,
        target: 'PERSON',
      } as never),
    ).toEqual({ definition: EMPTY_SEGMENT_DEFINITION, valid: true })
  })

  it('flags a definition that no longer parses', () => {
    expect(
      parseStoredSegmentDefinition({
        definition: { match: 'NOPE' },
        target: 'PERSON',
      } as never),
    ).toEqual({ definition: EMPTY_SEGMENT_DEFINITION, valid: false })
  })

  it('flags a rule that does not fit the target', () => {
    const result = parseStoredSegmentDefinition({
      definition: {
        match: 'ALL',
        conditions: [{ type: 'leadStage', stages: ['RECEIVED'] }],
      },
      target: 'PERSON',
    } as never)
    expect(result.valid).toBe(false)
    expect(result.definition.conditions).toHaveLength(1)
  })

  it('accepts a rule that fits the target', () => {
    expect(
      parseStoredSegmentDefinition({
        definition: {
          conditions: [{ type: 'leadStage', stages: ['RECEIVED'] }],
        },
        target: 'LEAD',
      } as never).valid,
    ).toBe(true)
  })
})

describe('toCrmSegmentDTO', () => {
  it('maps the segment with the parsed definition', () => {
    expect(
      toCrmSegmentDTO({
        id: 's1',
        name: 'Seg',
        description: null,
        target: 'PERSON',
        definition: {},
        createdAt: date,
        updatedAt: date,
      } as never),
    ).toEqual({
      id: 's1',
      name: 'Seg',
      description: null,
      target: 'PERSON',
      definition: EMPTY_SEGMENT_DEFINITION,
      valid: true,
      createdAt: date.toISOString(),
      updatedAt: date.toISOString(),
    })
  })
})
