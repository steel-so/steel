import 'server-only'
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { whatsappProviderError } from '@/src/errors'
import { err, ok, type Result } from '@/src/lib/result'

/**
 * Audio types the Meta Cloud API takes as they are:
 * https://developers.facebook.com/docs/whatsapp/cloud-api/reference/media
 * Browsers record `audio/webm` (Chrome/Edge), which Meta rejects with error
 * 131053, or `audio/ogg` (Firefox), which Meta takes only as mono Opus, so
 * both are rewritten when they are uploaded.
 */
const META_AUDIO_TYPES = new Set([
  'audio/aac',
  'audio/mp4',
  'audio/mpeg',
  'audio/amr',
])

/** Bare media type: lower-case, without `; codecs=...`. */
export function baseContentType(contentType: string): string {
  return contentType.split(';')[0]?.trim().toLowerCase() ?? ''
}

/** An audio upload Meta would refuse as is. */
export function needsAudioTranscode(contentType: string): boolean {
  const type = baseContentType(contentType)
  return type.startsWith('audio/') && !META_AUDIO_TYPES.has(type)
}

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString()
    })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) return resolve()
      reject(new Error(`ffmpeg exited with ${code}: ${stderr.slice(-1000)}`))
    })
  })
}

/** Mono Ogg/Opus (the format of a WhatsApp voice note). */
export async function transcodeToOggOpus(
  body: Buffer,
): Promise<Result<Buffer>> {
  const dir = await mkdtemp(join(tmpdir(), 'zap-audio-'))
  const id = randomBytes(8).toString('hex')
  const input = join(dir, `${id}-in`)
  const output = join(dir, `${id}-out.ogg`)
  try {
    await writeFile(input, body)
    await runFfmpeg([
      '-y',
      '-i',
      input,
      '-vn',
      // A recorder stamps packets with the clock, and Meta can refuse the
      // small gaps it leaves (131053): number the samples from zero instead.
      '-af',
      'asetpts=N/SR/TB',
      '-c:a',
      'libopus',
      '-application',
      'voip',
      '-b:a',
      '32k',
      '-ar',
      '48000',
      '-ac',
      '1',
      '-f',
      'ogg',
      output,
    ])
    return ok(await readFile(output))
  } catch {
    return err(
      whatsappProviderError(
        'Não foi possível converter o áudio. Tente gravar de novo ou envie um arquivo MP3/OGG.',
      ),
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
