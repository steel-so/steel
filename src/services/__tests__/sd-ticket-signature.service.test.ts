import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createFakeSdTicket } from '@/src/__tests__/factories/sd-ticket.factory'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { sdTabScope } from '@/src/__tests__/helpers/sd-ticket-tab.helpers'
import { databaseError, forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/lib/axiom/audit')
vi.mock('@/lib/axiom/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}))
vi.mock('@/src/repositories/sd-ticket.repository')
vi.mock('@/src/repositories/sd-ticket-signature.repository')
vi.mock('@/src/lib/storage/s3', () => ({
  ensureBucket: vi.fn(),
  getObject: vi.fn(),
  putObject: vi.fn(),
}))
vi.mock('../sd-ticket-tab-support', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../sd-ticket-tab-support')>()),
  loadSdTicketTab: vi.fn(),
  publishSdTicketTab: vi.fn(),
}))
vi.mock('../sd-ticket-engine', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../sd-ticket-engine')>()),
  SdTicketEngine: { touchActivity: vi.fn() },
}))
vi.mock('../sd-ticket-event-recorder', () => ({ recordSdTicketEvent: vi.fn() }))

import { logger } from '@/lib/axiom/logger'
import { ensureBucket, getObject, putObject } from '@/src/lib/storage/s3'
import { SdTicketRepository } from '@/src/repositories/sd-ticket.repository'
import { SdTicketSignatureRepository as Repo } from '@/src/repositories/sd-ticket-signature.repository'
import { recordSdTicketEvent } from '../sd-ticket-event-recorder'
import {
  decodeSdSignaturePng,
  SdTicketSignatureService as Service,
  sdTicketSnapshot,
  sha256Hex,
} from '../sd-ticket-signature.service'
import { loadSdTicketTab, publishSdTicketTab } from '../sd-ticket-tab-support'

const load = vi.mocked(loadSdTicketTab)
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('payload'),
])
const dataUrl = (buffer: Buffer) =>
  `data:image/png;base64,${buffer.toString('base64')}`

const totals = { costs: '10.00', parts: '5.00' }

const signatureRow = (over: Record<string, unknown> = {}) =>
  ({
    id: 'sg1',
    workspaceId: 'ws1',
    ticketId: 't1',
    purpose: 'Aceite do atendimento',
    signerName: 'Ana',
    signerDocument: null,
    signerEmail: null,
    signedBy: null,
    storageKey: 'k',
    imageSha256: sha256Hex(PNG),
    ticketSha256: 'x',
    signedAt: new Date('2026-01-01T00:00:00Z'),
    ...over,
  }) as never

describe('decodeSdSignaturePng', () => {
  it('accepts a PNG', () => {
    expect(expectOk(decodeSdSignaturePng(dataUrl(PNG)))).toEqual(PNG)
  })

  it('rejects non PNG content and too short buffers', () => {
    expectErr(
      decodeSdSignaturePng(dataUrl(Buffer.from('not a png at all'))),
      'VALIDATION_ERROR',
    )
    expectErr(
      decodeSdSignaturePng(dataUrl(PNG.subarray(0, 8))),
      'VALIDATION_ERROR',
    )
  })

  it('rejects images over 1.5 MB', () => {
    const big = Buffer.concat([PNG, Buffer.alloc(1.5 * 1024 * 1024)])
    expect(expectErr(decodeSdSignaturePng(dataUrl(big))).message).toMatch(
      /muito grande/,
    )
  })
})

describe('sdTicketSnapshot', () => {
  it('is a stable json of the ticket state', () => {
    const ticket = createFakeSdTicket({ id: 't1', number: 7 })
    const a = sdTicketSnapshot(ticket, totals)
    expect(JSON.parse(a)).toMatchObject({
      id: 't1',
      number: 7,
      costsTotal: '10.00',
      partsTotal: '5.00',
    })
    expect(sdTicketSnapshot(ticket, totals)).toBe(a)
  })
})

describe('SdTicketSignatureService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    load.mockResolvedValue(ok(sdTabScope()))
    vi.mocked(Repo.ticketTotals).mockResolvedValue(ok(totals) as never)
  })

  describe('list', () => {
    it('propagates scope errors', async () => {
      load.mockResolvedValue(err(forbidden('no')))
      expectErr(await Service.list('u', 'ws1', 't1'), 'FORBIDDEN')
    })

    it('propagates repository errors', async () => {
      vi.mocked(Repo.list).mockResolvedValue(err(databaseError('x')))
      expectErr(await Service.list('u', 'ws1', 't1'), 'DATABASE_ERROR')
    })

    it('maps rows', async () => {
      vi.mocked(Repo.list).mockResolvedValue(ok([signatureRow()]))
      const list = expectOk(await Service.list('u', 'ws1', 't1'))
      expect(list[0].id).toBe('sg1')
      expect(list[0].imageUrl).toContain('/signatures/sg1/image')
    })
  })

  describe('create', () => {
    const base = { image: dataUrl(PNG), signerName: 'Ana' }
    const dto = base as never

    beforeEach(() => {
      vi.mocked(SdTicketRepository.findById).mockResolvedValue(
        ok(createFakeSdTicket({ id: 't1' })) as never,
      )
      vi.mocked(Repo.create).mockResolvedValue(ok(signatureRow()))
    })

    it('propagates scope errors', async () => {
      load.mockResolvedValue(err(forbidden('no')))
      expectErr(await Service.create('u', 'ws1', 't1', dto), 'FORBIDDEN')
    })

    it('rejects an invalid image', async () => {
      expectErr(
        await Service.create('u', 'ws1', 't1', {
          ...base,
          image: dataUrl(Buffer.from('nope nope nope')),
        } as never),
        'VALIDATION_ERROR',
      )
    })

    it('propagates ticket reload and totals errors', async () => {
      vi.mocked(SdTicketRepository.findById).mockResolvedValueOnce(
        err(databaseError('x')),
      )
      expectErr(await Service.create('u', 'ws1', 't1', dto), 'DATABASE_ERROR')
      vi.mocked(Repo.ticketTotals).mockResolvedValueOnce(
        err(databaseError('x')),
      )
      expectErr(await Service.create('u', 'ws1', 't1', dto), 'DATABASE_ERROR')
    })

    it('returns a storage error when the upload fails', async () => {
      vi.mocked(putObject).mockRejectedValueOnce(new Error('s3 down'))
      expectErr(await Service.create('u', 'ws1', 't1', dto), 'STORAGE_ERROR')
      expect(logger.error).toHaveBeenCalled()
      vi.mocked(ensureBucket).mockRejectedValueOnce('boom')
      expectErr(await Service.create('u', 'ws1', 't1', dto), 'STORAGE_ERROR')
    })

    it('propagates a persistence error', async () => {
      vi.mocked(Repo.create).mockResolvedValue(err(databaseError('x')))
      expectErr(await Service.create('u', 'ws1', 't1', dto), 'DATABASE_ERROR')
      expect(recordSdTicketEvent).not.toHaveBeenCalled()
    })

    it('stores the png, hashes and records the signature with defaults', async () => {
      const out = expectOk(await Service.create('u', 'ws1', 't1', dto))
      expect(out.id).toBe('sg1')
      expect(putObject).toHaveBeenCalledWith(
        expect.objectContaining({ contentType: 'image/png', body: PNG }),
      )
      expect(Repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          purpose: 'Aceite do atendimento',
          signerDocument: null,
          signerEmail: null,
          signedById: 'u',
          imageSha256: sha256Hex(PNG),
        }),
      )
      expect(recordSdTicketEvent).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'signed' }),
      )
      expect(publishSdTicketTab).toHaveBeenCalled()
    })

    it('uses the provided purpose, document and e-mail', async () => {
      await Service.create('u', 'ws1', 't1', {
        ...base,
        purpose: 'Entrega',
        signerDocument: '123',
        signerEmail: 'a@b.c',
      } as never)
      expect(Repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          purpose: 'Entrega',
          signerDocument: '123',
          signerEmail: 'a@b.c',
        }),
      )
    })
  })

  describe('image', () => {
    it('propagates scope and lookup errors', async () => {
      load.mockResolvedValueOnce(err(forbidden('no')))
      expectErr(await Service.image('u', 'ws1', 't1', 'sg1'), 'FORBIDDEN')
      vi.mocked(Repo.findById).mockResolvedValue(err(databaseError('x')))
      expectErr(await Service.image('u', 'ws1', 't1', 'sg1'), 'DATABASE_ERROR')
    })

    it('returns the stored png', async () => {
      vi.mocked(Repo.findById).mockResolvedValue(ok(signatureRow()))
      vi.mocked(getObject).mockResolvedValue(PNG)
      expect(expectOk(await Service.image('u', 'ws1', 't1', 'sg1'))).toBe(PNG)
    })

    it('is not found when the object is gone', async () => {
      vi.mocked(Repo.findById).mockResolvedValue(ok(signatureRow()))
      vi.mocked(getObject).mockRejectedValue(new Error('NoSuchKey'))
      expectErr(
        await Service.image('u', 'ws1', 't1', 'sg1'),
        'SD_SIGNATURE_NOT_FOUND',
      )
    })
  })

  describe('verify', () => {
    beforeEach(() => {
      vi.mocked(Repo.findById).mockResolvedValue(ok(signatureRow()))
      vi.mocked(getObject).mockResolvedValue(PNG)
    })

    it('propagates scope, lookup and totals errors', async () => {
      load.mockResolvedValueOnce(err(forbidden('no')))
      expectErr(await Service.verify('u', 'ws1', 't1', 'sg1'), 'FORBIDDEN')
      vi.mocked(Repo.findById).mockResolvedValueOnce(err(databaseError('x')))
      expectErr(await Service.verify('u', 'ws1', 't1', 'sg1'), 'DATABASE_ERROR')
      vi.mocked(Repo.ticketTotals).mockResolvedValueOnce(
        err(databaseError('x')),
      )
      expectErr(await Service.verify('u', 'ws1', 't1', 'sg1'), 'DATABASE_ERROR')
    })

    it('reports an intact image and a changed ticket', async () => {
      const out = expectOk(await Service.verify('u', 'ws1', 't1', 'sg1'))
      expect(out.imageIntact).toBe(true)
      expect(out.ticketUnchanged).toBe(false)
      expect(out.computedImageSha256).toBe(sha256Hex(PNG))
      expect(logger.warn).not.toHaveBeenCalled()
    })

    it('reports an unchanged ticket when the hash matches', async () => {
      const scope = sdTabScope()
      load.mockResolvedValue(ok(scope))
      const hash = sha256Hex(sdTicketSnapshot(scope.ticket, totals))
      vi.mocked(Repo.findById).mockResolvedValue(
        ok(signatureRow({ ticketSha256: hash })),
      )
      expect(
        expectOk(await Service.verify('u', 'ws1', 't1', 'sg1')).ticketUnchanged,
      ).toBe(true)
    })

    it('flags a tampered or missing image', async () => {
      vi.mocked(getObject).mockResolvedValueOnce(Buffer.from('other'))
      expect(
        expectOk(await Service.verify('u', 'ws1', 't1', 'sg1')).imageIntact,
      ).toBe(false)
      vi.mocked(getObject).mockRejectedValueOnce(new Error('gone'))
      const missing = expectOk(await Service.verify('u', 'ws1', 't1', 'sg1'))
      expect(missing.computedImageSha256).toBeNull()
      expect(logger.warn).toHaveBeenLastCalledWith(
        'servicedesk.signature.integrity_mismatch',
        expect.objectContaining({ missing: true }),
      )
    })
  })
})
