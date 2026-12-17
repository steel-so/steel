/**
 * Text hygiene for `ask_user_choice`. Option labels come from user data
 * (list and template names) and from the model; they are shown as plain
 * text and fed back to the model as data, so control and invisible
 * formatting characters are removed and every field has a hard length cap.
 */

export const QUESTION_MAX = 300
export const LABEL_MAX = 80
export const DESCRIPTION_MAX = 160
export const OTHER_TEXT_MAX = 200

/** Zero-width, bidi override/isolate and BOM characters. */
function isInvisibleFormat(code: number): boolean {
  return (
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2060 && code <= 0x2064) ||
    (code >= 0x2066 && code <= 0x2069) ||
    code === 0xfeff
  )
}

/**
 * Plain single-line text: control characters (newlines and tabs become a
 * space), invisible formatting and surplus whitespace are dropped, then the
 * result is cut at `max` characters (with an ellipsis).
 */
export function sanitizeChoiceText(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  let out = ''
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code === 0x09 || code === 0x0a || code === 0x0d) {
      out += ' '
    } else if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) {
      // C0/C1 control character: dropped.
    } else if (!isInvisibleFormat(code)) {
      out += char
    }
  }
  const text = out.replace(/\s+/g, ' ').trim()
  const chars = [...text]
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : text
}

/** Case- and accent-insensitive form used to match a search term. */
export function foldForSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}
