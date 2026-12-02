import { getObjectWithContentType } from '@/src/lib/storage/s3'
import { isPublicBucket } from '@/src/lib/storage/workspace-files'

/**
 * The PDF render reads the app's own uploaded images from storage and inlines
 * them as `data:` URIs, so Chromium (JavaScript off, every request filtered)
 * never has to reach the public host from inside the worker network. Only
 * public buckets are read, exactly what the public `/media/` proxy serves, so
 * an author cannot pull a private object into a PDF.
 */

export const INLINE_MAX_IMAGE_BYTES = 8 * 1024 * 1024
export const INLINE_MAX_TOTAL_BYTES = 48 * 1024 * 1024
export const INLINE_MAX_IMAGES = 60

const IMAGE_TYPE = /^image\/(png|jpe?g|webp|gif|avif)$/i
const URL_IN_HTML = /https?:\/\/[^\s"'()<>\\]+/g

export interface StoredImage {
  body: Buffer
  contentType: string
}

export type ReadStoredImage = (ref: {
  bucket: string
  key: string
}) => Promise<StoredImage>

/** `<base>/<bucket>/<key>` → bucket and key, or null for any other URL. */
export function storedMediaRef(
  url: string,
  mediaBases: readonly string[],
): { bucket: string; key: string } | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  const clean = `${parsed.origin}${parsed.pathname}`
  for (const base of mediaBases) {
    const prefix = `${base.replace(/\/+$/, '')}/`
    if (!clean.startsWith(prefix)) continue
    let rest: string
    try {
      rest = decodeURIComponent(clean.slice(prefix.length))
    } catch {
      return null
    }
    const slash = rest.indexOf('/')
    if (slash <= 0) return null
    const bucket = rest.slice(0, slash)
    const key = rest.slice(slash + 1)
    if (!key || key.split('/').includes('..') || !isPublicBucket(bucket)) {
      return null
    }
    return { bucket, key }
  }
  return null
}

/**
 * Replaces every stored-image URL of the HTML by a data URI. Best effort and
 * bounded: a URL that cannot be read, is not an image or would pass the size
 * limits stays as it was and loads over the network like before.
 */
export async function inlineStoredImages(
  html: string,
  mediaBases: readonly string[],
  read: ReadStoredImage = (ref) => getObjectWithContentType(ref),
): Promise<string> {
  const urls = [...new Set(html.match(URL_IN_HTML) ?? [])]
  let total = 0
  let count = 0
  let result = html
  for (const url of urls) {
    if (count >= INLINE_MAX_IMAGES) break
    const ref = storedMediaRef(url, mediaBases)
    if (!ref) continue
    try {
      const image = await read(ref)
      const type = image.contentType.split(';')[0].trim()
      if (
        !IMAGE_TYPE.test(type) ||
        image.body.length === 0 ||
        image.body.length > INLINE_MAX_IMAGE_BYTES ||
        total + image.body.length > INLINE_MAX_TOTAL_BYTES
      ) {
        continue
      }
      total += image.body.length
      count += 1
      result = result
        .split(url)
        .join(`data:${type};base64,${image.body.toString('base64')}`)
    } catch {}
  }
  return result
}
