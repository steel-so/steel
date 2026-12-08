import { beforeEach, describe, expect, it, vi } from 'vitest'
import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { databaseError, forbidden } from '@/src/errors'
import { err, ok } from '@/src/lib/result'

vi.mock('@/src/repositories/crm-google-presence.repository')
vi.mock('../authz', () => ({ assertModuleMember: vi.fn() }))
vi.mock('../crm-google-ai', () => ({ runGoogleSuggestion: vi.fn() }))
vi.mock('../crm-google-token', () => ({ googleLocationAccessFor: vi.fn() }))
vi.mock('@/lib/axiom/audit', () => ({ auditMutation: vi.fn() }))
vi.mock('@/lib/env/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/env/server')>()),
  BETTER_AUTH_URL: 'https://steel.example.com/',
}))
vi.mock('@/src/lib/social/blob-store', () => ({
  putBlob: vi.fn(),
  removeBlob: vi.fn(),
}))
vi.mock('@/src/lib/google-business/client', () => ({
  createMedia: vi.fn(),
  deleteMedia: vi.fn(),
  getAttributes: vi.fn(),
  getLocation: vi.fn(),
  listAttributeMetadata: vi.fn(),
  listMedia: vi.fn(),
  patchAttributes: vi.fn(),
  patchLocation: vi.fn(),
  searchCategories: vi.fn(),
}))
vi.mock('@/src/lib/google-business/links', () => ({
  buildLinks: vi.fn(() => ({ links: true })),
}))
vi.mock('@/src/lib/google-business/ai-prompts', () => ({
  buildDescriptionSystem: vi.fn(() => 'SYSTEM'),
  fitToLimit: vi.fn((text: string) => `fit:${text}`),
}))
vi.mock('@/src/lib/google-business/profile', () => ({
  buildLocationPatch: vi.fn(() => ({ updateMask: 'title', body: { t: 1 } })),
  mapCategories: vi.fn(() => [{ id: 'c' }]),
  mapLocationToProfile: vi.fn(),
  mergeWithCurrent: vi.fn(() => ({ merged: true })),
  validatePeriods: vi.fn(),
}))

import { BETTER_AUTH_URL } from '@/lib/env/server'
import { buildDescriptionSystem } from '@/src/lib/google-business/ai-prompts'
import * as client from '@/src/lib/google-business/client'
import {
  mapLocationToProfile,
  validatePeriods,
} from '@/src/lib/google-business/profile'
import { putBlob, removeBlob } from '@/src/lib/social/blob-store'
import { CrmGoogleConnectionRepository } from '@/src/repositories/crm-google-presence.repository'
import { assertModuleMember } from '../authz'
import { runGoogleSuggestion } from '../crm-google-ai'
import { CrmGoogleProfileService as Service } from '../crm-google-profile.service'
import { googleLocationAccessFor } from '../crm-google-token'

const dbErr = () => err(databaseError('x')) as never
const access = {
  accessToken: 'tok',
  accountName: 'accounts/1',
  locationName: 'locations/2',
  fullLocationName: 'accounts/1/locations/2',
  connection: {
    id: 'gc1',
    placeId: 'cp',
    mapsUri: 'cm',
    newReviewUri: 'cn',
    replyTone: 'FRIENDLY',
  },
}
const profile = {
  title: 'Loja',
  placeId: null,
  mapsUri: 'pm',
  newReviewUri: null,
  latitude: 1,
  longitude: 2,
  address: 'Rua A',
  description: 'desc',
  primaryCategory: { displayName: 'Padaria' },
  additionalCategories: [{ displayName: 'Café' }],
}

describe('CrmGoogleProfileService', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(assertModuleMember).mockResolvedValue(ok({} as never))
    vi.mocked(googleLocationAccessFor).mockResolvedValue(ok(access) as never)
    vi.mocked(mapLocationToProfile).mockReturnValue(profile as never)
    vi.mocked(client.getLocation).mockResolvedValue(ok({ loc: 1 }) as never)
    vi.mocked(client.listMedia).mockResolvedValue(
      ok({ total: 3, items: [] }) as never,
    )
    vi.mocked(client.getAttributes).mockResolvedValue(ok([]) as never)
  })

  describe.each([
    ['get', () => Service.get('u', 'w')],
    ['update', () => Service.update('u', 'w', {} as never)],
    ['searchCategories', () => Service.searchCategories('u', 'w', 'x')],
    ['listAttributes', () => Service.listAttributes('u', 'w')],
    [
      'updateAttributes',
      () => Service.updateAttributes('u', 'w', { attributes: [] } as never),
    ],
    ['listPhotos', () => Service.listPhotos('u', 'w')],
    [
      'addPhoto',
      () =>
        Service.addPhoto(
          'u',
          'w',
          { bytes: new ArrayBuffer(20000), contentType: 'image/png' },
          'COVER',
        ),
    ],
    ['deletePhoto', () => Service.deletePhoto('u', 'w', 'x')],
    ['getLinks', () => Service.getLinks('u', 'w')],
    ['suggestDescription', () => Service.suggestDescription('u', 'w')],
  ])('%s guards', (_name, call) => {
    it('requires CRM social access', async () => {
      vi.mocked(assertModuleMember).mockResolvedValue(err(forbidden('no')))
      expectErr(await call(), 'FORBIDDEN')
    })

    it('requires a connected location', async () => {
      vi.mocked(googleLocationAccessFor).mockResolvedValue(dbErr())
      expectErr(await call(), 'DATABASE_ERROR')
    })
  })

  describe('get', () => {
    it('maps the profile with photo and attribute counts', async () => {
      vi.mocked(client.getAttributes).mockResolvedValue(
        ok([{ values: [true] }, { values: [] }, {}]) as never,
      )
      expectOk(await Service.get('u', 'w'))
      expect(mapLocationToProfile).toHaveBeenCalledWith(
        { loc: 1 },
        { photoCount: 3, attributesFilled: 1 },
      )
    })

    it('hides the extras when they fail but fails when the location does', async () => {
      vi.mocked(client.listMedia).mockResolvedValue(dbErr())
      vi.mocked(client.getAttributes).mockResolvedValue(dbErr())
      expectOk(await Service.get('u', 'w'))
      expect(mapLocationToProfile).toHaveBeenCalledWith(
        { loc: 1 },
        { photoCount: null, attributesFilled: null },
      )
      vi.mocked(client.getLocation).mockResolvedValue(dbErr())
      expectErr(await Service.get('u', 'w'), 'DATABASE_ERROR')
    })
  })

  describe('update', () => {
    beforeEach(() => {
      vi.mocked(client.patchLocation).mockResolvedValue(ok({}) as never)
    })

    it('rejects invalid opening hours', async () => {
      vi.mocked(validatePeriods).mockReturnValueOnce('horário inválido')
      expectErr(
        await Service.update('u', 'w', { hours: [] } as never),
        'VALIDATION_ERROR',
      )
    })

    it('propagates current profile read errors', async () => {
      vi.mocked(client.getLocation).mockResolvedValueOnce(dbErr())
      expectErr(await Service.update('u', 'w', {} as never), 'DATABASE_ERROR')
    })

    it('audits and returns patch failures', async () => {
      vi.mocked(client.patchLocation).mockResolvedValue(dbErr())
      expectErr(
        await Service.update('u', 'w', { hours: [] } as never),
        'DATABASE_ERROR',
      )
      expect(vi.mocked(client.patchLocation)).toHaveBeenCalledWith(
        'tok',
        'locations/2',
        'title',
        { t: 1 },
      )
    })

    it('patches without touching the stored title when it did not change', async () => {
      expectOk(await Service.update('u', 'w', { description: 'x' } as never))
      expect(CrmGoogleConnectionRepository.setLocation).not.toHaveBeenCalled()
    })

    it('keeps the cached title in sync when it changes', async () => {
      expectOk(await Service.update('u', 'w', { title: 'Novo' } as never))
      expect(CrmGoogleConnectionRepository.setLocation).toHaveBeenCalledWith(
        'gc1',
        {
          accountName: 'accounts/1',
          locationName: 'locations/2',
          locationTitle: 'Novo',
          placeId: 'cp',
          mapsUri: 'cm',
          newReviewUri: 'cn',
        },
      )
    })
  })

  describe('searchCategories', () => {
    it('maps found categories and propagates errors', async () => {
      vi.mocked(client.searchCategories).mockResolvedValueOnce(dbErr())
      expectErr(await Service.searchCategories('u', 'w', 'p'), 'DATABASE_ERROR')
      vi.mocked(client.searchCategories).mockResolvedValueOnce(ok([]) as never)
      expect(expectOk(await Service.searchCategories('u', 'w', 'p'))).toEqual([
        { id: 'c' },
      ])
    })
  })

  describe('listAttributes', () => {
    it('propagates metadata errors', async () => {
      vi.mocked(client.listAttributeMetadata).mockResolvedValue(dbErr())
      expectErr(await Service.listAttributes('u', 'w'), 'DATABASE_ERROR')
    })

    it('keeps only live BOOL attributes, with values, sorted by group and name', async () => {
      vi.mocked(client.listAttributeMetadata).mockResolvedValue(
        ok([
          {
            parent: 'attributes/b',
            valueType: 'BOOL',
            displayName: 'Wi-Fi',
            groupDisplayName: 'Serviços',
          },
          {
            parent: 'attributes/a',
            valueType: 'BOOL',
            displayName: 'Estacionamento',
            groupDisplayName: 'Serviços',
          },
          { parent: 'attributes/c', valueType: 'BOOL' },
          { parent: 'attributes/d', valueType: 'ENUM' },
          { parent: 'attributes/e', valueType: 'BOOL', deprecated: true },
          { valueType: 'BOOL' },
        ]) as never,
      )
      vi.mocked(client.getAttributes).mockResolvedValue(
        ok([
          { name: 'attributes/b', values: [true] },
          { name: 'attributes/a', values: ['x'] },
          { values: [true] },
        ]) as never,
      )
      expect(expectOk(await Service.listAttributes('u', 'w'))).toEqual([
        {
          name: 'attributes/c',
          displayName: 'attributes/c',
          group: null,
          editable: true,
          value: null,
        },
        {
          name: 'attributes/a',
          displayName: 'Estacionamento',
          group: 'Serviços',
          editable: true,
          value: null,
        },
        {
          name: 'attributes/b',
          displayName: 'Wi-Fi',
          group: 'Serviços',
          editable: true,
          value: true,
        },
      ])
    })

    it('ignores a failed current attributes read', async () => {
      vi.mocked(client.listAttributeMetadata).mockResolvedValue(ok([]) as never)
      vi.mocked(client.getAttributes).mockResolvedValue(dbErr())
      expect(expectOk(await Service.listAttributes('u', 'w'))).toEqual([])
    })
  })

  describe('updateAttributes', () => {
    it('patches and propagates errors', async () => {
      const dto = { attributes: [{ name: 'a', value: true }] } as never
      vi.mocked(client.patchAttributes).mockResolvedValueOnce(dbErr())
      expectErr(await Service.updateAttributes('u', 'w', dto), 'DATABASE_ERROR')
      vi.mocked(client.patchAttributes).mockResolvedValueOnce(
        ok(undefined) as never,
      )
      expectOk(await Service.updateAttributes('u', 'w', dto))
    })
  })

  describe('listPhotos', () => {
    it('propagates media errors', async () => {
      vi.mocked(client.listMedia).mockResolvedValue(dbErr())
      expectErr(await Service.listPhotos('u', 'w'), 'DATABASE_ERROR')
    })

    it('keeps only named image items', async () => {
      vi.mocked(client.listMedia).mockResolvedValue(
        ok({
          total: 4,
          items: [
            {
              name: 'm1',
              googleUrl: 'u1',
              thumbnailUrl: 't1',
              locationAssociation: { category: 'COVER' },
              createTime: 'd',
            },
            { name: 'm2', googleUrl: 'u2' },
            { name: 'm3', googleUrl: 'u3', mediaFormat: 'VIDEO' },
            { googleUrl: 'u4' },
          ],
        }) as never,
      )
      expect(expectOk(await Service.listPhotos('u', 'w'))).toEqual([
        {
          name: 'm1',
          url: 'u1',
          thumbnailUrl: 't1',
          category: 'COVER',
          createdAt: 'd',
        },
        {
          name: 'm2',
          url: 'u2',
          thumbnailUrl: 'u2',
          category: null,
          createdAt: null,
        },
      ])
    })
  })

  describe('addPhoto', () => {
    const bytes = (size: number) => new ArrayBuffer(size)

    it.each([
      [
        'an unsupported type',
        { bytes: bytes(20000), contentType: 'image/gif' },
        'COVER',
      ],
      [
        'a too large photo',
        { bytes: bytes(5 * 1024 * 1024 + 1), contentType: 'image/png' },
        'COVER',
      ],
      [
        'a too small photo',
        { bytes: bytes(100), contentType: 'image/png' },
        'COVER',
      ],
      [
        'an unknown category',
        { bytes: bytes(20000), contentType: 'image/png' },
        'NOPE',
      ],
    ])('rejects %s', async (_label, file, category) => {
      expectErr(
        await Service.addPhoto('u', 'w', file, category),
        'VALIDATION_ERROR',
      )
      expect(putBlob).not.toHaveBeenCalled()
    })

    it('uploads through the temporary blob and always removes it', async () => {
      vi.mocked(putBlob).mockResolvedValue('tk' as never)
      vi.mocked(client.createMedia).mockResolvedValue(ok({}) as never)
      expectOk(
        await Service.addPhoto(
          'u',
          'w',
          { bytes: bytes(20000), contentType: 'image/jpeg' },
          'COVER',
        ),
      )
      expect(client.createMedia).toHaveBeenCalledWith(
        'tok',
        'accounts/1/locations/2',
        {
          sourceUrl: `${BETTER_AUTH_URL.replace(/\/$/, '')}/api/social/blob/tk`,
          category: 'COVER',
        },
      )
      expect(removeBlob).toHaveBeenCalledWith('tk')
    })

    it('removes the blob and propagates Google failures', async () => {
      vi.mocked(putBlob).mockResolvedValue('tk' as never)
      vi.mocked(client.createMedia).mockResolvedValue(dbErr())
      expectErr(
        await Service.addPhoto(
          'u',
          'w',
          { bytes: bytes(20000), contentType: 'image/png' },
          'COVER',
        ),
        'DATABASE_ERROR',
      )
      expect(removeBlob).toHaveBeenCalledWith('tk')
    })
  })

  describe('deletePhoto', () => {
    it('only deletes photos of the connected location', async () => {
      expectErr(
        await Service.deletePhoto('u', 'w', 'accounts/9/locations/9/media/x'),
        'CRM_GOOGLE_API_FAILED',
      )
      expect(client.deleteMedia).not.toHaveBeenCalled()
    })

    it('deletes and propagates errors', async () => {
      const name = 'accounts/1/locations/2/media/x'
      vi.mocked(client.deleteMedia).mockResolvedValueOnce(dbErr())
      expectErr(await Service.deletePhoto('u', 'w', name), 'DATABASE_ERROR')
      vi.mocked(client.deleteMedia).mockResolvedValueOnce(
        ok(undefined) as never,
      )
      expectOk(await Service.deletePhoto('u', 'w', name))
      expect(client.deleteMedia).toHaveBeenLastCalledWith('tok', name)
    })
  })

  describe('getLinks', () => {
    it('propagates location errors', async () => {
      vi.mocked(client.getLocation).mockResolvedValue(dbErr())
      expectErr(await Service.getLinks('u', 'w'), 'DATABASE_ERROR')
    })

    it('builds links falling back to the stored connection data', async () => {
      expect(expectOk(await Service.getLinks('u', 'w'))).toEqual({
        links: true,
      })
      const { buildLinks } = await import('@/src/lib/google-business/links')
      expect(buildLinks).toHaveBeenCalledWith(
        expect.objectContaining({
          placeId: 'cp',
          mapsUri: 'pm',
          newReviewUri: 'cn',
        }),
      )
    })
  })

  describe('suggestDescription', () => {
    it('propagates location and AI errors', async () => {
      vi.mocked(client.getLocation).mockResolvedValueOnce(dbErr())
      expectErr(await Service.suggestDescription('u', 'w'), 'DATABASE_ERROR')
      vi.mocked(runGoogleSuggestion).mockResolvedValueOnce(dbErr())
      expectErr(await Service.suggestDescription('u', 'w'), 'DATABASE_ERROR')
    })

    it('builds the prompt from the profile and fits the answer', async () => {
      vi.mocked(runGoogleSuggestion).mockResolvedValue(ok('Texto'))
      expect(expectOk(await Service.suggestDescription('u', 'w'))).toEqual({
        suggestion: 'fit:Texto',
      })
      expect(buildDescriptionSystem).toHaveBeenCalledWith({
        title: 'Loja',
        categories: ['Padaria', 'Café'],
        address: 'Rua A',
        currentDescription: 'desc',
        tone: 'FRIENDLY',
      })
    })

    it('drops a missing primary category', async () => {
      vi.mocked(mapLocationToProfile).mockReturnValue({
        ...profile,
        primaryCategory: null,
        additionalCategories: [],
      } as never)
      vi.mocked(runGoogleSuggestion).mockResolvedValue(ok('T'))
      await Service.suggestDescription('u', 'w')
      expect(buildDescriptionSystem).toHaveBeenCalledWith(
        expect.objectContaining({ categories: [] }),
      )
    })
  })
})
