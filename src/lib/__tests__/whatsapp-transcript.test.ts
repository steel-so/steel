import { describe, expect, it } from 'vitest'
import {
  readableText,
  transcribableExtension,
} from '@/src/lib/whatsapp/transcript'

describe('readableText', () => {
  it('prefers the text, then what was spoken', () => {
    expect(readableText({ text: ' Oi ', transcript: 'x' })).toBe('Oi')
    expect(readableText({ text: ' ', transcript: ' Bom dia ' })).toBe(
      'Áudio transcrito: Bom dia',
    )
    expect(readableText({ text: null })).toBeNull()
  })
})

describe('transcribableExtension', () => {
  const file = (head: string | number[]) =>
    Buffer.concat([
      typeof head === 'string'
        ? Buffer.from(head, 'latin1')
        : Buffer.from(head),
      Buffer.alloc(32),
    ])

  it.each([
    ['ogg', 'OggS'],
    ['wav', 'RIFF'],
    ['flac', 'fLaC'],
    ['mp3', 'ID3'],
    ['mp3', [0xff, 0xf3, 0xc4, 0xc4]],
    ['mp3', [0xff, 0xfb, 0x90, 0x00]],
    ['m4a', '\0\0\0\x20ftypM4A '],
    ['webm', [0x1a, 0x45, 0xdf, 0xa3]],
  ])('recognizes %s by its content', (extension, head) => {
    expect(transcribableExtension(file(head))).toBe(extension)
  })

  it.each([
    ['AAC', [0xff, 0xf1, 0x50, 0x80]],
    ['AMR', '#!AMR\n'],
    ['PDF', '%PDF-1.7'],
  ])('refuses %s', (_name, head) => {
    expect(transcribableExtension(file(head))).toBeNull()
  })

  it('refuses a truncated file', () => {
    expect(transcribableExtension(Buffer.alloc(0))).toBeNull()
    expect(transcribableExtension(Buffer.from([0xff]))).toBeNull()
  })
})
