import { describe, expect, it } from 'vitest'
import {
  sdSignatureImageUrl,
  toSdTicketSignatureDTO,
} from '../sd-ticket-signature.mapper'

describe('sd-ticket-signature mapper', () => {
  it('builds the image url', () => {
    expect(sdSignatureImageUrl('w', 't', 's')).toBe(
      '/api/workspaces/w/servicedesk/tickets/t/signatures/s/image',
    )
  })

  it('maps a signature row', () => {
    const signedAt = new Date('2026-01-02T03:04:05.000Z')
    const dto = toSdTicketSignatureDTO({
      id: 's',
      workspaceId: 'w',
      ticketId: 't',
      purpose: 'CLOSURE',
      signerName: 'Ana',
      signerDocument: '123',
      signerEmail: 'a@b.c',
      signedBy: 'u',
      imageSha256: 'h1',
      ticketSha256: 'h2',
      signedAt,
    } as never)
    expect(dto).toMatchObject({
      id: 's',
      ticketId: 't',
      purpose: 'CLOSURE',
      imageUrl: '/api/workspaces/w/servicedesk/tickets/t/signatures/s/image',
      signedAt: signedAt.toISOString(),
    })
  })
})
