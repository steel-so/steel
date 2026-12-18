import { examples, validateAvatar } from 'open-bot-avatar'
import { describe, expect, it, vi } from 'vitest'
import {
  AVATAR_DESCRIPTION_MAX_CHARS,
  buildAvatarGenerationPrompt,
  generateAvatarDefinition,
  parseAvatarDescription,
  sanitizeGeneratedAvatar,
} from '@/src/lib/steel-agents/avatar-generation'

const mug = examples.find((e) => e.id === 'mug')
if (!mug) throw new Error('mug example missing')

describe('parseAvatarDescription', () => {
  it('trims and collapses whitespace', () => {
    expect(parseAvatarDescription('  uma   xícara\n sorrindo ')).toEqual({
      ok: true,
      value: 'uma xícara sorrindo',
    })
  })

  it('rejects empty, non-string and too long text', () => {
    expect(parseAvatarDescription('   ').ok).toBe(false)
    expect(parseAvatarDescription(42).ok).toBe(false)
    expect(
      parseAvatarDescription('a'.repeat(AVATAR_DESCRIPTION_MAX_CHARS + 1)).ok,
    ).toBe(false)
  })

  it('rejects personal data', () => {
    expect(parseAvatarDescription('avatar de ana@example.com').ok).toBe(false)
    expect(parseAvatarDescription('cpf 123.456.789-09').ok).toBe(false)
    expect(parseAvatarDescription('cnpj 12.345.678/0001-95').ok).toBe(false)
    expect(parseAvatarDescription('ligue 11 91234-5678 já').ok).toBe(false)
  })
})

describe('sanitizeGeneratedAvatar', () => {
  it('accepts a plain JSON definition', () => {
    const result = sanitizeGeneratedAvatar(JSON.stringify(mug))
    expect(result.ok).toBe(true)
    if (result.ok) expect(validateAvatar(result.value).ok).toBe(true)
  })

  it('accepts a code fence with prose around it', () => {
    const text = `Aqui está:\n\`\`\`json\n${JSON.stringify(mug)}\n\`\`\`\nPronto.`
    expect(sanitizeGeneratedAvatar(text).ok).toBe(true)
  })

  it('drops unknown keys instead of keeping them', () => {
    const text = JSON.stringify({
      ...mug,
      script: '<script>alert(1)</script>',
      eyes: { ...mug.eyes, onload: 'x' },
    })
    const result = sanitizeGeneratedAvatar(text)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(Object.keys(result.value).sort()).toEqual([
        'body',
        'eyes',
        'id',
        'name',
        'version',
      ])
      expect(Object.keys(result.value.eyes).sort()).toEqual([
        'scale',
        'spacing',
        'x',
        'y',
      ])
    }
  })

  it('rejects markup and non-path characters in the path', () => {
    for (const path of [
      'M10 10L90 10L90 90Z<script>',
      'M10 10 url(#x)',
      'M10 10L90 10L90 90Z" onload="x',
      'javascript:alert(1)',
    ]) {
      const text = JSON.stringify({ ...mug, body: { path } })
      expect(sanitizeGeneratedAvatar(text).ok, path).toBe(false)
    }
  })

  it('normalizes the id and name', () => {
    const text = JSON.stringify({
      ...mug,
      id: 'Xícara Quente!',
      name: '<b>Oi</b>',
    })
    const result = sanitizeGeneratedAvatar(text)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.id).toBe('xicara-quente')
      expect(result.value.name).toBe('bOi/b')
    }
  })

  it('rejects empty, oversized, non-JSON and non-object answers', () => {
    expect(sanitizeGeneratedAvatar('').ok).toBe(false)
    expect(sanitizeGeneratedAvatar(null).ok).toBe(false)
    expect(sanitizeGeneratedAvatar('sem json').ok).toBe(false)
    expect(sanitizeGeneratedAvatar('{ nope }').ok).toBe(false)
    const huge = `{"a":"${'x'.repeat(9000)}"}`
    expect(sanitizeGeneratedAvatar(huge).ok).toBe(false)
    expect(sanitizeGeneratedAvatar('[1,2]').ok).toBe(false)
  })

  it('reports the library errors for bad geometry', () => {
    const text = JSON.stringify({ ...mug, eyes: { ...mug.eyes, scale: 9 } })
    const result = sanitizeGeneratedAvatar(text)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.errors.join(' ')).toContain('scale')
  })
})

describe('buildAvatarGenerationPrompt', () => {
  it('keeps the description out of the system prompt', () => {
    const prompt = buildAvatarGenerationPrompt('um robô <b>azul</b>')
    expect(prompt.system).not.toContain('robô')
    expect(prompt.user).toContain('<description>')
    expect(prompt.user).toContain('um robô  b azul /b ')
    expect(prompt.system).toContain('"id":"mug"')
  })

  it('adds the previous errors on a retry', () => {
    const prompt = buildAvatarGenerationPrompt('x', ['eyes outside the body'])
    expect(prompt.user).toContain('- eyes outside the body')
  })
})

describe('generateAvatarDefinition', () => {
  it('returns the first valid answer', async () => {
    const complete = vi.fn().mockResolvedValue(JSON.stringify(mug))
    const result = await generateAvatarDefinition('caneca', { complete })
    expect(result).toMatchObject({ ok: true, attempts: 1 })
    expect(complete).toHaveBeenCalledTimes(1)
  })

  it('retries with the errors and recovers', async () => {
    const complete = vi
      .fn()
      .mockResolvedValueOnce('lixo')
      .mockResolvedValueOnce(JSON.stringify(mug))
    const result = await generateAvatarDefinition('caneca', { complete })
    expect(result).toMatchObject({ ok: true, attempts: 2 })
    expect(complete.mock.calls[1][0].user).toContain('no JSON object')
  })

  it('gives up after 2 retries (3 calls)', async () => {
    const complete = vi.fn().mockResolvedValue('lixo')
    const result = await generateAvatarDefinition('caneca', { complete })
    expect(result).toMatchObject({ ok: false, attempts: 3 })
    expect(complete).toHaveBeenCalledTimes(3)
  })

  it('caps retries and treats a throwing model as a failed attempt', async () => {
    const complete = vi.fn().mockRejectedValue(new Error('down'))
    const result = await generateAvatarDefinition('caneca', {
      complete,
      maxRetries: 10,
    })
    expect(result).toMatchObject({ ok: false, attempts: 3 })
    expect(complete).toHaveBeenCalledTimes(3)
  })

  it('does not retry when maxRetries is 0', async () => {
    const complete = vi.fn().mockResolvedValue('lixo')
    await generateAvatarDefinition('caneca', { complete, maxRetries: 0 })
    expect(complete).toHaveBeenCalledTimes(1)
  })
})
