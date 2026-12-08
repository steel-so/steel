import { describe, expect, it } from 'vitest'
import type {
  SdTicketApprovalWithRelations,
  SdTicketApprovalWithTicket,
} from '@/src/repositories/sd-ticket-approval.repository'
import {
  SD_PUBLIC_SUMMARY_MAX,
  toSdPublicApprovalDTO,
  toSdTicketApprovalDTO,
} from '../sd-ticket-approval.mapper'

const date = new Date('2026-10-14T12:00:00Z')

function publicRow(overrides: { requestedBy?: null } = {}) {
  return {
    status: 'PENDING',
    workspace: { name: 'Stratus' },
    approverName: 'Ana',
    requestedBy: { name: 'Beto' },
    message: 'Aprova?',
    comment: null,
    expiresAt: date,
    respondedAt: null,
    ticket: {
      title: 'Chamado',
      type: 'INCIDENT',
      phase: { name: 'Aberto' },
      description: '<p>Detalhe</p>',
    },
    ...overrides,
  } as unknown as SdTicketApprovalWithTicket
}

describe('toSdTicketApprovalDTO()', () => {
  it('should map dates and keep the optional ones null', () => {
    const base = {
      id: 'a1',
      ticketId: 't1',
      approverName: 'Ana',
      approverEmail: 'ana@example.com',
      approver: null,
      status: 'PENDING',
      message: null,
      comment: null,
      requestedBy: null,
      sentAt: null,
      respondedAt: null,
      expiresAt: date,
      createdAt: date,
      updatedAt: date,
    }

    const empty = toSdTicketApprovalDTO(
      base as unknown as SdTicketApprovalWithRelations,
    )
    const filled = toSdTicketApprovalDTO({
      ...base,
      sentAt: date,
      respondedAt: date,
    } as unknown as SdTicketApprovalWithRelations)

    expect(empty.sentAt).toBeNull()
    expect(empty.respondedAt).toBeNull()
    expect(filled.sentAt).toBe(date.toISOString())
    expect(filled.respondedAt).toBe(date.toISOString())
  })
})

describe('toSdPublicApprovalDTO()', () => {
  it('should summarize the description as plain text', () => {
    const dto = toSdPublicApprovalDTO(publicRow(), 'INC-1')

    expect(dto.ticket).toMatchObject({
      code: 'INC-1',
      title: 'Chamado',
      phaseName: 'Aberto',
      summary: 'Detalhe',
    })
    expect(dto.requestedByName).toBe('Beto')
  })

  it('should return a null summary for a missing or blank description', () => {
    const missing = publicRow()
    missing.ticket.description = null
    const blank = publicRow()
    blank.ticket.description = '<p> </p>'

    expect(toSdPublicApprovalDTO(missing, 'c').ticket.summary).toBeNull()
    expect(toSdPublicApprovalDTO(blank, 'c').ticket.summary).toBeNull()
  })

  it('should truncate a long description and tolerate no requester', () => {
    const row = publicRow({ requestedBy: null })
    row.ticket.description = `<p>${'a'.repeat(SD_PUBLIC_SUMMARY_MAX + 50)}</p>`

    const dto = toSdPublicApprovalDTO(row, 'c')

    expect(dto.requestedByName).toBeNull()
    expect(dto.ticket.summary).toHaveLength(SD_PUBLIC_SUMMARY_MAX)
    expect(dto.ticket.summary?.endsWith('…')).toBe(true)
  })
})
