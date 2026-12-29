import { describe, expect, it } from 'vitest'
import { seedSdTicket } from '@/src/__tests__/factories/sd-ticket.factory'
import { seedSdPhase } from '@/src/__tests__/factories/sd-ticket-context.factory'
import { seedUser } from '@/src/__tests__/factories/user.factory'
import { seedWorkspace } from '@/src/__tests__/factories/workspace.factory'
import { expectOk } from '@/src/__tests__/helpers/result.helpers'
import { prisma } from '@/src/lib/prisma'
import { SdTicketParticipantRepository } from '../sd-ticket-participant.repository'

describe('SdTicketParticipantRepository', () => {
  it('adds idempotently and removes', async () => {
    const [workspace, user, adder] = await Promise.all([
      seedWorkspace(),
      seedUser(),
      seedUser(),
    ])
    const phase = await seedSdPhase(workspace.id)
    const ticket = await seedSdTicket(workspace.id, phase.id)

    expect(
      expectOk(
        await SdTicketParticipantRepository.add(ticket.id, user.id, adder.id),
      ),
    ).toBe(true)
    expect(
      expectOk(
        await SdTicketParticipantRepository.add(ticket.id, user.id, null),
      ),
    ).toBe(false)
    const row = await prisma.sdTicketParticipant.findFirstOrThrow({
      where: { ticketId: ticket.id },
    })
    expect(row.addedById).toBe(adder.id)

    expect(
      expectOk(await SdTicketParticipantRepository.remove(ticket.id, user.id)),
    ).toBe(true)
    expect(
      expectOk(await SdTicketParticipantRepository.remove(ticket.id, user.id)),
    ).toBe(false)
  })
})
