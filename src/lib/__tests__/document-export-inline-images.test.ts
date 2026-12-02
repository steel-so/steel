import { describe, expect, it, vi } from 'vitest'

vi.mock('@/src/lib/storage/s3', () => ({ getObjectWithContentType: vi.fn() }))

import {
  INLINE_MAX_IMAGE_BYTES,
  inlineStoredImages,
  storedMediaRef,
} from '../document-export/inline-images'

const BASES = ['https://app.example.com/media', 'https://files.example.com']
const URL_OK = 'https://app.example.com/media/crm-email-images/ws1/a.png'
const PNG = Buffer.from('png-bytes')

describe('storedMediaRef()', () => {
  it('should map the proxy and MinIO public URLs of a public bucket', () => {
    expect(storedMediaRef(URL_OK, BASES)).toEqual({
      bucket: 'crm-email-images',
      key: 'ws1/a.png',
    })
    expect(
      storedMediaRef(
        'https://files.example.com/crm-email-images/ws1/b.png',
        BASES,
      ),
    ).toEqual({ bucket: 'crm-email-images', key: 'ws1/b.png' })
  })

  it('should ignore other hosts, private buckets and traversal', () => {
    expect(
      storedMediaRef('https://evil.com/media/crm-email-images/a.png', BASES),
    ).toBeNull()
    expect(
      storedMediaRef(
        'https://app.example.com/media/database-backups/a.sql',
        BASES,
      ),
    ).toBeNull()
    expect(
      storedMediaRef(
        'https://app.example.com/media/crm-email-images/../x',
        BASES,
      ),
    ).toBeNull()
    expect(
      storedMediaRef('https://app.example.com/media/crm-email-images', BASES),
    ).toBeNull()
    expect(storedMediaRef('not a url', BASES)).toBeNull()
  })
})

describe('inlineStoredImages()', () => {
  const html = `<img src="${URL_OK}"><div style="background-image:url(${URL_OK})"></div><img src="https://cdn.other.com/x.png">`

  it('should inline every use of a stored image and keep external ones', async () => {
    const read = vi
      .fn()
      .mockResolvedValue({ body: PNG, contentType: 'image/png' })
    const out = await inlineStoredImages(html, BASES, read)
    const uri = `data:image/png;base64,${PNG.toString('base64')}`
    expect(out.split(uri)).toHaveLength(3)
    expect(out).toContain('https://cdn.other.com/x.png')
    expect(read).toHaveBeenCalledTimes(1)
  })

  it('should keep the URL when the read fails or the file is not a small image', async () => {
    for (const read of [
      vi.fn().mockRejectedValue(new Error('NoSuchKey')),
      vi.fn().mockResolvedValue({ body: PNG, contentType: 'text/html' }),
      vi
        .fn()
        .mockResolvedValue({ body: Buffer.alloc(0), contentType: 'image/png' }),
      vi.fn().mockResolvedValue({
        body: Buffer.alloc(INLINE_MAX_IMAGE_BYTES + 1),
        contentType: 'image/png',
      }),
    ]) {
      expect(await inlineStoredImages(html, BASES, read)).toBe(html)
    }
  })
})
