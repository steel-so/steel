import { type OpenAI, toFile } from 'openai'

/**
 * Speech-to-text with OpenAI, whatever the chat provider of the
 * workspace (Claude does not transcribe audio). Shared by the WhatsApp
 * auto-reply (audio messages) and the call recordings (ADR 0043). The caller
 * resolves the client (`getOpenAiClient()`), so a missing key stays its
 * decision.
 */
export const TRANSCRIPTION_MODEL = 'gpt-transcribe'

/** OpenAI list price of `gpt-transcribe`, per minute of audio (US$). */
export const TRANSCRIPTION_USD_PER_MINUTE = 0.0045

/** Without it the model usually spells phone numbers, dates and times out. */
const NUMBERS_AS_DIGITS_PROMPT =
  'Escreva números, datas, horários e telefones com algarismos.'

export interface AudioTranscription {
  text: string
  /** Audio length reported by the provider, when it reports one. */
  durationSeconds: number | null
}

/**
 * Transcribes one audio file. Returns `null` for an empty transcription;
 * provider errors are thrown for the caller to log and degrade.
 */
export async function transcribeAudio(
  client: OpenAI,
  audio: Buffer,
  filename: string,
  options: { language?: string } = {},
): Promise<AudioTranscription | null> {
  const file = await toFile(audio, filename)
  const response = (await client.audio.transcriptions.create({
    file,
    model: TRANSCRIPTION_MODEL,
    prompt: NUMBERS_AS_DIGITS_PROMPT,
    ...(options.language && { language: options.language }),
  })) as { text?: string; usage?: { seconds?: number } }
  const text = response.text?.trim()
  if (!text) return null
  return { text, durationSeconds: response.usage?.seconds ?? null }
}

/** Cost (US$) of transcribing `seconds` of audio under the platform margin. */
export function priceTranscription(seconds: number, margin = 1): number {
  const minutes = Math.max(0, seconds) / 60
  return Math.round(minutes * TRANSCRIPTION_USD_PER_MINUTE * margin * 1e6) / 1e6
}
