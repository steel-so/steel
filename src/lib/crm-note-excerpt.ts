const MAX_LENGTH = 120

/** First non-empty line of a note body, tags stripped and trimmed to fit a list row. */
export function noteExcerpt(body: string | null | undefined): string | null {
  if (!body) return null
  const plain = body
    .replace(/<\/(p|div|li|h[1-6])>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]*>/g, '')
  const firstLine = plain
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean)
  if (!firstLine) return null
  return firstLine.length > MAX_LENGTH
    ? `${firstLine.slice(0, MAX_LENGTH - 1).trimEnd()}…`
    : firstLine
}
