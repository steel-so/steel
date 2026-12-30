import type { FusedChunk, RankedChunk } from './fusion'

/**
 * The text of a search a model reads: whole chunks of the best sources, best
 * first, until the character budget is spent. The answer is anywhere in a
 * chunk, so an excerpt around a query word would usually cut it off. Pure.
 */

export interface PassageChunk extends RankedChunk {
  chunkIndex: number
  content: string
}

export interface SourcePassage<T extends PassageChunk> {
  /** Best-ranked chunk: carries the title, link and date of the source. */
  best: T
  /** The chosen chunks in reading order; '' when the budget ran out. */
  text: string
}

const GAP = '\n[…]\n'
/** A repeat shorter than this is a coincidence, not the chunk overlap. */
const MIN_OVERLAP = 20
const MAX_OVERLAP = 400

/** Joins consecutive chunks without repeating the overlap between them. */
function append(text: string, next: string): string {
  const longest = Math.min(MAX_OVERLAP, text.length, next.length)
  for (let size = longest; size >= MIN_OVERLAP; size--) {
    if (text.endsWith(next.slice(0, size))) return text + next.slice(size)
  }
  return `${text}\n${next}`
}

function read(chunks: readonly PassageChunk[]): string {
  const ordered = [...chunks].sort((a, b) => a.chunkIndex - b.chunkIndex)
  let text = ''
  ordered.forEach((chunk, i) => {
    if (i === 0) text = chunk.content
    else if (chunk.chunkIndex === ordered[i - 1].chunkIndex + 1) {
      text = append(text, chunk.content)
    } else text += GAP + chunk.content
  })
  return text
}

export function selectPassages<T extends PassageChunk>(
  fused: readonly FusedChunk<T>[],
  limits: { sources: number; chunksPerSource: number; chars: number },
): SourcePassage<T>[] {
  const sources = new Map<string, { best: T; chosen: T[] }>()
  let spent = 0
  for (const { chunk } of fused) {
    const key = `${chunk.sourceType}:${chunk.sourceId}`
    let source = sources.get(key)
    if (!source) {
      if (sources.size >= limits.sources) continue
      source = { best: chunk, chosen: [] }
      sources.set(key, source)
    }
    if (source.chosen.length >= limits.chunksPerSource) continue
    if (spent + chunk.content.length > limits.chars) continue
    source.chosen.push(chunk)
    spent += chunk.content.length
  }
  return [...sources.values()].map(({ best, chosen }) => ({
    best,
    text: read(chosen),
  }))
}
