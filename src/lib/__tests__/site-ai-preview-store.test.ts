import { describe, expect, it, vi } from 'vitest'
import {
  loadPreviewDraft,
  previewKey,
  savePreviewDraft,
} from '@/src/lib/site-ai/fidelity/refine/preview-store'
import { PREVIEW_TOKEN_TTL_SECONDS } from '@/src/lib/site-ai/fidelity/refine/preview-token'

const draft = { theme: {}, header: null, footer: null, pages: [] }

describe('preview draft store', () => {
  it('saves the draft as JSON with the token TTL', async () => {
    const redis = { set: vi.fn().mockResolvedValue('OK'), get: vi.fn() }
    await savePreviewDraft(redis, 'abc', draft)
    expect(redis.set).toHaveBeenCalledWith(
      'site-ai:preview:abc',
      JSON.stringify(draft),
      'EX',
      PREVIEW_TOKEN_TTL_SECONDS,
    )
    expect(previewKey('abc')).toBe('site-ai:preview:abc')
  })

  it('loads a stored draft', async () => {
    const redis = {
      set: vi.fn(),
      get: vi.fn().mockResolvedValue(JSON.stringify(draft)),
    }
    expect(await loadPreviewDraft(redis, 'abc')).toEqual(draft)
  })

  it('returns null when missing, malformed or without pages', async () => {
    const redis = { set: vi.fn(), get: vi.fn() }
    redis.get.mockResolvedValueOnce(null)
    expect(await loadPreviewDraft(redis, 'a')).toBeNull()
    redis.get.mockResolvedValueOnce('{not json')
    expect(await loadPreviewDraft(redis, 'a')).toBeNull()
    redis.get.mockResolvedValueOnce(JSON.stringify({ pages: 'x' }))
    expect(await loadPreviewDraft(redis, 'a')).toBeNull()
  })
})
