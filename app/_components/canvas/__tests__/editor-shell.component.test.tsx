import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CanvasDocument } from '@/src/lib/canvas/types'
import {
  clearDraft,
  draftStorageKey,
  readDraft,
  writeDraft,
} from '../lib/draft-recovery'

const doc: CanvasDocument = {
  catalog: 'demo',
  version: 1,
  rootId: 'root',
  nodes: { root: { id: 'root', type: 'demo.page', props: {}, children: [] } },
}

beforeEach(() => {
  window.localStorage.clear()
})

describe('draft recovery', () => {
  it('round-trips a draft and clears it', () => {
    const key = draftStorageKey('t1')
    writeDraft(key, doc)
    expect(readDraft(key)?.doc).toEqual(doc)
    clearDraft(key)
    expect(readDraft(key)).toBeNull()
  })

  it('ignores missing keys and unreadable data', () => {
    expect(readDraft(null)).toBeNull()
    expect(readDraft('steel:canvas-draft:none')).toBeNull()
    window.localStorage.setItem('steel:canvas-draft:bad', '{oops')
    expect(readDraft('steel:canvas-draft:bad')).toBeNull()
    window.localStorage.setItem('steel:canvas-draft:shape', '{"savedAt":1}')
    expect(readDraft('steel:canvas-draft:shape')).toBeNull()
    expect(() => writeDraft(null, doc)).not.toThrow()
    expect(() => clearDraft(null)).not.toThrow()
  })

  it('keys by page address by default', () => {
    expect(draftStorageKey()).toContain(window.location.pathname)
  })

  it('survives blocked storage', () => {
    const spy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('full')
      })
    expect(() => writeDraft('steel:canvas-draft:x', doc)).not.toThrow()
    spy.mockRestore()
  })
})
