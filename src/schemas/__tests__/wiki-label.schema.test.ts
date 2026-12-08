import { describe, expect, it } from 'vitest'
import {
  CreateWikiLabelSchema,
  UpdateWikiLabelSchema,
} from '../wiki-label.schema'

describe('CreateWikiLabelSchema', () => {
  it('should default the color to gray', () => {
    expect(CreateWikiLabelSchema.parse({ name: ' Docs ' })).toEqual({
      name: 'Docs',
      color: 'gray',
    })
  })

  it('should reject an unknown color or an empty name', () => {
    expect(
      CreateWikiLabelSchema.safeParse({ name: 'x', color: 'black' }).success,
    ).toBe(false)
    expect(CreateWikiLabelSchema.safeParse({ name: '  ' }).success).toBe(false)
  })
})

describe('UpdateWikiLabelSchema', () => {
  it('should require a name or a color', () => {
    expect(UpdateWikiLabelSchema.safeParse({}).success).toBe(false)
    expect(UpdateWikiLabelSchema.safeParse({ name: 'x' }).success).toBe(true)
    expect(UpdateWikiLabelSchema.safeParse({ color: 'red' }).success).toBe(true)
  })
})
