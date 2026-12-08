import { describe, expect, it } from 'vitest'
import { withTimestamps } from '../_shared'
import { toCrmCommunicationBlockDTO } from '../crm-communication-block.mapper'
import { toCrmProductRelationDTO } from '../crm-product-relation.mapper'
import { toCrmStickyNoteDTO } from '../crm-sticky-note.mapper'
import { toInvitationDTO } from '../invitation.mapper'
import { toSiteRedirectDTO } from '../site-redirect.mapper'
import { toUserPreferenceDTO } from '../user-preference.mapper'
import { toWhatsAppAiMediaDTO } from '../whatsapp-ai-media.mapper'
import { toWhatsAppCloseStatusDTO } from '../whatsapp-close-status.mapper'
import { toWikiLabelDTO } from '../wiki-label.mapper'

const date = new Date('2026-01-02T03:04:05.000Z')
const iso = date.toISOString()

describe('withTimestamps', () => {
  it('serializes both dates', () => {
    expect(withTimestamps({ createdAt: date, updatedAt: date })).toEqual({
      createdAt: iso,
      updatedAt: iso,
    })
  })
})

describe('toCrmCommunicationBlockDTO', () => {
  const row = (over: Record<string, unknown> = {}) =>
    ({
      id: 'b1',
      kind: 'EMAIL',
      value: 'a@b.c',
      channelScope: 'ALL',
      reason: 'SPAM',
      note: null,
      source: 'MANUAL',
      createdById: 'u1',
      createdAt: date,
      expiresAt: null,
      removedAt: null,
      removedById: null,
      removedReason: null,
      ...over,
    }) as never

  it('keeps optional dates null', () => {
    const dto = toCrmCommunicationBlockDTO(row())
    expect(dto.expiresAt).toBeNull()
    expect(dto.removedAt).toBeNull()
    expect(dto.createdAt).toBe(iso)
  })

  it('serializes expiry and removal dates', () => {
    const dto = toCrmCommunicationBlockDTO(
      row({ expiresAt: date, removedAt: date, removedById: 'u2' }),
    )
    expect(dto.expiresAt).toBe(iso)
    expect(dto.removedAt).toBe(iso)
    expect(dto.removedById).toBe('u2')
  })
})

describe('toCrmProductRelationDTO', () => {
  it('maps the relation with the related product name', () => {
    expect(
      toCrmProductRelationDTO({
        id: 'r1',
        productId: 'p1',
        relatedProductId: 'p2',
        relatedProduct: { name: 'Plano B' },
        relation: 'UPSELL',
        minContractAgeDays: 30,
        note: 'n',
        createdAt: date,
        updatedAt: date,
      } as never),
    ).toEqual({
      id: 'r1',
      productId: 'p1',
      relatedProductId: 'p2',
      relatedProductName: 'Plano B',
      relation: 'UPSELL',
      minContractAgeDays: 30,
      note: 'n',
      createdAt: iso,
      updatedAt: iso,
    })
  })
})

describe('toCrmStickyNoteDTO', () => {
  const base = {
    id: 'n1',
    color: 'YELLOW',
    workspaceId: 'w1',
    createdById: 'u1',
    createdAt: date,
    updatedAt: date,
  }

  it('keeps the content', () => {
    const content = { type: 'doc', content: [{ type: 'paragraph' }] }
    expect(toCrmStickyNoteDTO({ ...base, content } as never).content).toEqual(
      content,
    )
  })

  it('falls back to an empty doc', () => {
    expect(
      toCrmStickyNoteDTO({ ...base, content: null } as never).content,
    ).toEqual({ type: 'doc', content: [] })
  })
})

describe('toInvitationDTO', () => {
  it('maps the invitation', () => {
    expect(
      toInvitationDTO({
        id: 'i1',
        email: 'a@b.c',
        role: 'MEMBER',
        status: 'PENDING',
        expiresAt: date,
        workspaceId: 'w1',
        projectId: null,
        invitedById: 'u1',
        createdAt: date,
        updatedAt: date,
        token: 'secret',
      } as never),
    ).toEqual({
      id: 'i1',
      email: 'a@b.c',
      role: 'MEMBER',
      status: 'PENDING',
      expiresAt: iso,
      workspaceId: 'w1',
      projectId: null,
      invitedById: 'u1',
      createdAt: iso,
      updatedAt: iso,
    })
  })
})

describe('toSiteRedirectDTO', () => {
  it('maps the redirect', () => {
    expect(
      toSiteRedirectDTO({
        id: 'r',
        siteId: 's',
        fromPath: '/a',
        toPath: '/b',
        permanent: true,
        createdAt: date,
        updatedAt: date,
      } as never),
    ).toEqual({
      id: 'r',
      siteId: 's',
      fromPath: '/a',
      toPath: '/b',
      permanent: true,
      createdAt: iso,
      updatedAt: iso,
    })
  })
})

describe('toUserPreferenceDTO', () => {
  it('picks only the preference fields', () => {
    const prefs = {
      theme: 'dark',
      smoothCursor: true,
      quickSendShortcut: 'ENTER',
      timezone: 'America/Recife',
      weekStartsOn: 1,
      weekendDays: [0, 6],
      singleKeyShortcuts: false,
    }
    expect(toUserPreferenceDTO({ ...prefs, userId: 'u' } as never)).toEqual(
      prefs,
    )
  })
})

describe('toWhatsAppAiMediaDTO', () => {
  const row = (mediaType: string) =>
    ({
      id: 'm1',
      workspaceId: 'w1',
      key: 'k',
      name: 'n',
      whenToSend: 'w',
      mediaUrl: 'u',
      mediaType,
      mimeType: 'video/mp4',
      fileName: 'f',
      sizeBytes: 10,
      active: true,
      createdAt: date,
      updatedAt: date,
    }) as never

  it('keeps VIDEO', () => {
    expect(toWhatsAppAiMediaDTO(row('VIDEO')).mediaType).toBe('VIDEO')
  })

  it('maps anything else to IMAGE', () => {
    const dto = toWhatsAppAiMediaDTO(row('IMAGE'))
    expect(dto.mediaType).toBe('IMAGE')
    expect(dto.createdAt).toBe(iso)
    expect(toWhatsAppAiMediaDTO(row('DOC')).mediaType).toBe('IMAGE')
  })
})

describe('toWhatsAppCloseStatusDTO', () => {
  it('maps the status', () => {
    expect(
      toWhatsAppCloseStatusDTO({
        id: 's',
        label: 'Resolvido',
        outcome: 'WON',
        position: 2,
        workspaceId: 'w',
      } as never),
    ).toEqual({ id: 's', label: 'Resolvido', outcome: 'WON', position: 2 })
  })
})

describe('toWikiLabelDTO', () => {
  const label = {
    id: 'l',
    workspaceId: 'w',
    name: 'n',
    color: 'RED',
    createdAt: date,
    updatedAt: date,
  }

  it('defaults pageCount to zero', () => {
    expect(toWikiLabelDTO(label as never).pageCount).toBe(0)
  })

  it('keeps the page count and timestamps', () => {
    expect(toWikiLabelDTO({ ...label, pageCount: 4 } as never)).toMatchObject({
      pageCount: 4,
      color: 'RED',
      createdAt: iso,
    })
  })
})
