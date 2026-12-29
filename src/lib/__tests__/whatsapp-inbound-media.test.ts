import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/env/_server', () => ({
  MINIO_ENDPOINT: 'http://minio:9000',
  MINIO_PUBLIC_URL: 'https://app/media',
}))
vi.mock('@/src/lib/storage/s3', () => ({
  getObjectWithContentType: vi.fn(),
}))
vi.mock('@/src/lib/safe-fetch/fetch-file', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@/src/lib/safe-fetch/fetch-file')>()
  return { ...original, fetchFile: vi.fn(original.fetchFile) }
})
vi.mock('@/src/services/media/_media', () => ({ persistObject: vi.fn() }))

import { expectErr, expectOk } from '@/src/__tests__/helpers/result.helpers'
import { ok } from '@/src/lib/result'
import { fetchFile } from '@/src/lib/safe-fetch/fetch-file'
import { getObjectWithContentType } from '@/src/lib/storage/s3'
import { persistObject } from '@/src/services/media/_media'
import {
  downloadRemoteMediaToStorage,
  readInboundMedia,
} from '../whatsapp/media'

const fetchMock = vi.fn(async () => new Response('internal data'))

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
  vi.mocked(persistObject).mockResolvedValue(ok('https://app/media/x'))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('downloadRemoteMediaToStorage()', () => {
  it.each([
    'http://169.254.169.254/latest/meta-data/',
    'http://127.0.0.1/',
    'http://10.0.0.5/',
    'http://[::1]/',
    'http://localhost/',
    'http://minio.internal/',
    'http://93.184.216.34:9000/',
    'file:///etc/hostname',
  ])('refuses %s and stores nothing', async (url) => {
    expectErr(
      await downloadRemoteMediaToStorage({ workspaceId: 'ws1', url }),
      'STORAGE_ERROR',
    )
    expect(fetchMock).not.toHaveBeenCalled()
    expect(persistObject).not.toHaveBeenCalled()
  })

  it('stores the file with the type the provider informed', async () => {
    vi.mocked(fetchFile).mockResolvedValueOnce({
      ok: true,
      body: Buffer.from('jpg'),
      contentType: 'image/jpeg',
    })

    const stored = expectOk(
      await downloadRemoteMediaToStorage({
        workspaceId: 'ws1',
        url: 'https://cdn.example.com/a',
        headers: { Authorization: 'Bearer t' },
      }),
    )

    expect(stored.contentType).toBe('image/jpeg')
    expect(fetchFile).toHaveBeenCalledWith('https://cdn.example.com/a', {
      headers: { Authorization: 'Bearer t' },
    })
    expect(persistObject).toHaveBeenCalledWith(
      expect.objectContaining({
        key: expect.stringMatching(/^ws1\/.+\.jpg$/),
        body: Buffer.from('jpg'),
      }),
    )
  })
})

describe('readInboundMedia()', () => {
  it('reads a stored file straight from the bucket', async () => {
    vi.mocked(getObjectWithContentType).mockResolvedValue({
      body: Buffer.from('ogg'),
      contentType: 'audio/ogg',
    })

    expect(
      await readInboundMedia(
        'ws1',
        'https://app/media/whatsapp-media/ws1/a.ogg',
      ),
    ).toEqual(Buffer.from('ogg'))
    expect(fetchFile).not.toHaveBeenCalled()
  })

  it('returns null for an address that is not public', async () => {
    expect(await readInboundMedia('ws1', 'http://127.0.0.1/a.ogg')).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
