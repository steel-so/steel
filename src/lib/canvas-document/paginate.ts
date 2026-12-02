import type { DocumentLayoutSettings } from './styles'
import { type DocumentTheme, documentPageBox } from './theme'

/**
 * Screen pagination of the `paged` layout (preview and public link).
 *
 * The document stays one flowing `.d-doc`; the sheets are drawn by a CSS
 * overlay (`::before`, strips of `--d-page-gap` every `--d-page-h`) and this
 * pass pushes every block that would touch a strip to the next sheet with a
 * margin, so cards, figures, table rows and headings are never cut. The PDF
 * does not use it: Chromium paginates by itself with `@page` and the same
 * `break-*` rules (see `printCss` in `styles.ts`).
 */

const MM_TO_PX = 96 / 25.4

/** Space between two sheets on screen, in px. */
export const PAGE_GAP_PX = 24

const SUBPIXEL_PX = 1.5

/** Narrowest container that still shows sheets (below it: continuous). */
export const MIN_PAGINATED_WIDTH = 600

/**
 * Blocks that must not be cut by a page boundary: the same set the print
 * stylesheet marks with `break-inside:avoid`, plus text blocks and rows.
 */
export const PAGINATION_ATOMS = [
  '.d-heading',
  '.d-text',
  '.d-callout',
  '.d-table tbody tr',
  '.d-pricing-table tbody tr',
  '.d-figure',
  '.d-video',
  '.d-gallery figure',
  '.d-stat',
  '.d-testimonial',
  '.d-toc',
  '.d-contact',
  '.d-card',
  '.d-field',
  '.d-pricing-totals',
  '.d-band',
  '.d-root li',
  '.d-root blockquote',
  '.d-section--cover',
  '.d-pagebreak',
  '[data-page-break-before]',
].join(',')

export interface PaginationConfig {
  enabled: boolean
  /** Sheet size in mm (orientation applied). */
  pageWidthMm: number
  pageHeightMm: number
  /** Theme page margin in mm: free space kept at the top of a new sheet. */
  marginMm: number
}

export function documentPaginationConfig(
  theme: DocumentTheme,
  settings: DocumentLayoutSettings,
): PaginationConfig {
  const page = documentPageBox(settings)
  return {
    enabled: settings.layout === 'paged',
    pageWidthMm: page.width,
    pageHeightMm: page.height,
    marginMm: theme.pageMargin,
  }
}

interface Shift {
  el: HTMLElement
  prop: 'marginTop' | 'paddingTop' | 'height'
  previous: string
}

/** Remove everything a previous pass wrote. */
function reset(doc: HTMLElement, shifts: Shift[]) {
  for (const shift of shifts.reverse())
    shift.el.style[shift.prop] = shift.previous
  shifts.length = 0
  doc.style.minHeight = ''
}

function push(el: HTMLElement, delta: number, shifts: Shift[]) {
  if (delta <= 0) return
  if (el.tagName === 'TR') {
    for (const cell of Array.from(el.children) as HTMLElement[]) {
      const current = Number.parseFloat(getComputedStyle(cell).paddingTop) || 0
      shifts.push({
        el: cell,
        prop: 'paddingTop',
        previous: cell.style.paddingTop,
      })
      cell.style.paddingTop = `${current + delta}px`
    }
    return
  }
  const current = Number.parseFloat(getComputedStyle(el).marginTop) || 0
  shifts.push({ el, prop: 'marginTop', previous: el.style.marginTop })
  el.style.marginTop = `${current + delta}px`
}

/**
 * Lays the sheets out. Returns the number of pages (0 when the container is
 * too narrow and the document stays continuous).
 */
export function paginateDocument(
  doc: HTMLElement,
  config: PaginationConfig,
  shifts: Shift[],
): number {
  reset(doc, shifts)
  doc.removeAttribute('data-paginated')
  doc.style.removeProperty('--d-page-h')
  doc.style.removeProperty('--d-page-gap')
  const docRect = doc.getBoundingClientRect()
  // A transform on an ancestor (the dialog's open animation) shrinks every
  // rect; the layout width does not, so the ratio brings rects back to px.
  const k = docRect.width > 0 ? doc.offsetWidth / docRect.width : 1
  const width = doc.offsetWidth
  if (!config.enabled || width < MIN_PAGINATED_WIDTH) return 0

  const pageH = (width * config.pageHeightMm) / config.pageWidthMm
  const scale = width / (config.pageWidthMm * MM_TO_PX)
  const margin = Math.min(config.marginMm * MM_TO_PX * scale, pageH / 6)
  const stride = pageH + PAGE_GAP_PX
  const usableBottom = pageH - margin
  const usable = usableBottom - margin
  const origin = docRect.top

  const atoms = Array.from(doc.querySelectorAll<HTMLElement>(PAGINATION_ATOMS))
  for (const el of atoms.slice(0, 2500)) {
    const rect = el.getBoundingClientRect()
    const rectHeight = rect.height * k
    const isBreak = el.classList.contains('d-pagebreak')
    if (rect.width === 0 && rect.height === 0 && !isBreak) continue
    const top = (rect.top - origin) * k
    // Sub-pixel tolerance: a block pushed to a sheet start can land a hair
    // above it and must not be read as sitting in the strip of the last one.
    const page = Math.floor((top + SUBPIXEL_PX) / stride)
    const rel = Math.max(0, top - page * stride)
    const nextStart = (page + 1) * stride
    const isSection =
      el.tagName === 'SECTION' || el.classList.contains('d-section')

    if (isBreak) {
      // Explicit break: fill the rest of the sheet, the next block starts on
      // a fresh one. Already at the top of a sheet: nothing to do.
      if (rel > margin + 2) {
        shifts.push({ el, prop: 'height', previous: el.style.height })
        el.style.height = `${nextStart - top}px`
      }
      continue
    }
    const target = isSection ? nextStart : nextStart + margin

    // The section asks for a new page (`pageBreakBefore`).
    if (el.hasAttribute('data-page-break-before')) {
      if (top > 2 && rel > margin + 2) push(el, nextStart - top, shifts)
      continue
    }
    // A block that starts inside the strip between two sheets.
    if (rel >= pageH) {
      push(el, target - top, shifts)
      continue
    }
    // Covers are whole sheets.
    if (el.classList.contains('d-section--cover')) {
      if (rel > 2) push(el, nextStart - top, shifts)
      continue
    }
    let bottom = top + rectHeight
    // Headings stay with what follows (a couple of lines at least).
    if (el.classList.contains('d-heading')) {
      const next = el.nextElementSibling as HTMLElement | null
      if (next) {
        const nextRect = next.getBoundingClientRect()
        bottom = Math.max(
          bottom,
          (nextRect.top - origin) * k + Math.min(nextRect.height * k, 72),
        )
      }
    }
    const height = bottom - top
    if (page * stride + pageH < bottom - SUBPIXEL_PX && height <= pageH) {
      // Crosses the sheet: a block that fits a whole sheet (a flush page
      // image) restarts at the top of the next one, any other one below its
      // margin.
      if (height > usable && rel > 2) push(el, nextStart - top, shifts)
      else if (height <= usable && rel > margin + 2) {
        push(el, target - top, shifts)
      }
    } else if (
      height <= usable &&
      page * stride + usableBottom < bottom &&
      rel > margin + 2
    ) {
      push(el, target - top, shifts)
    }
  }

  const total = Math.max(
    1,
    Math.ceil((doc.scrollHeight + PAGE_GAP_PX) / stride),
  )
  doc.style.minHeight = `${total * stride - PAGE_GAP_PX}px`
  doc.style.setProperty('--d-page-h', `${pageH}px`)
  doc.style.setProperty('--d-page-gap', `${PAGE_GAP_PX}px`)
  doc.setAttribute('data-paginated', '')
  return total
}

export type { Shift as PaginationShift }
