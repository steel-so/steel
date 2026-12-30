/** How a machine transcript is introduced wherever a person reads it. */
export const TRANSCRIPT_LABEL = 'Transcrição automática'

interface ReadableMessage {
  text: string | null
  transcript?: string | null
}

/** What the message says, in words: its text, else what was spoken in it. */
export function readableText(message: ReadableMessage): string | null {
  const text = message.text?.trim()
  if (text) return text
  const transcript = message.transcript?.trim()
  return transcript ? `Áudio transcrito: ${transcript}` : null
}

const startsWith = (audio: Buffer, text: string, offset = 0) =>
  audio.toString('latin1', offset, offset + text.length) === text

/**
 * File extension the transcription API accepts, read from the content: a
 * WhatsApp voice note arrives as `audio/ogg; codecs=opus` and is often stored
 * with a generic extension. `null` for formats the API refuses (AAC, AMR).
 */
export function transcribableExtension(audio: Buffer): string | null {
  if (startsWith(audio, 'OggS')) return 'ogg'
  if (startsWith(audio, 'RIFF')) return 'wav'
  if (startsWith(audio, 'fLaC')) return 'flac'
  if (startsWith(audio, 'ID3')) return 'mp3'
  if (startsWith(audio, 'ftyp', 4)) return 'm4a'
  if (audio.length < 4) return null
  if (audio.readUInt32BE(0) === 0x1a45dfa3) return 'webm'
  const isMpegFrame = audio[0] === 0xff && (audio[1] & 0xe0) === 0xe0
  const isAac = (audio[1] & 0x06) === 0
  return isMpegFrame && !isAac ? 'mp3' : null
}
