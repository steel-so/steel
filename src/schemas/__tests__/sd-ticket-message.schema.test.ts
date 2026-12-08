import { describe, expect, it } from 'vitest'
import {
  ListSdTicketMessagesSchema,
  SdAttachmentDownloadQuerySchema,
} from '../sd-ticket-message.schema'

describe('ListSdTicketMessagesSchema', () => {
  it('should default and coerce the limit', () => {
    expect(ListSdTicketMessagesSchema.parse({}).limit).toBe(50)
    expect(
      ListSdTicketMessagesSchema.parse({ limit: '10', before: 'm1' }),
    ).toEqual({ limit: 10, before: 'm1' })
  })
})

describe('SdAttachmentDownloadQuerySchema', () => {
  it.each([
    ['1', true],
    ['true', true],
    ['0', false],
    ['false', false],
    [undefined, false],
  ])('should map %s to %s', (input, expected) => {
    expect(SdAttachmentDownloadQuerySchema.parse({ download: input })).toEqual({
      download: expected,
    })
  })
})
