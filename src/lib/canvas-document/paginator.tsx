'use client'

import { useEffect, useRef, useState } from 'react'
import {
  PAGE_GAP_PX,
  type PaginationConfig,
  type PaginationShift,
  paginateDocument,
} from './paginate'

/**
 * Runs the screen pagination (see `paginate.ts`) over the rendered document
 * under `root` and shows a "Página X de N" pill while the reader scrolls.
 * Renders nothing outside the `paged` layout or on narrow containers.
 */
export function DocumentPaginator({
  root,
  config,
}: {
  root: HTMLElement | null
  config: PaginationConfig
}) {
  const [pages, setPages] = useState(0)
  const [current, setCurrent] = useState(1)
  const docRef = useRef<HTMLElement | null>(null)
  const { enabled, pageWidthMm, pageHeightMm, marginMm } = config

  useEffect(() => {
    if (!root) return
    const doc = root.querySelector<HTMLElement>('.d-doc')
    docRef.current = doc
    if (!doc) return
    const settings = { enabled, pageWidthMm, pageHeightMm, marginMm }
    const shifts: PaginationShift[] = []
    let frame = 0
    let lastWidth = -1
    let lastHeight = -1

    const run = () => {
      frame = 0
      const total = paginateDocument(doc, settings, shifts)
      lastWidth = doc.offsetWidth
      lastHeight = doc.scrollHeight
      setPages(total)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(run)
    }
    const observer = new ResizeObserver(() => {
      // Our own margins change the height once; only a real change repeats.
      if (
        Math.abs(doc.offsetWidth - lastWidth) > 0.5 ||
        Math.abs(doc.scrollHeight - lastHeight) > 1
      ) {
        schedule()
      }
    })
    observer.observe(doc)
    schedule()
    void document.fonts?.ready.then(schedule)
    return () => {
      observer.disconnect()
      if (frame) cancelAnimationFrame(frame)
      paginateDocument(doc, { ...settings, enabled: false }, shifts)
      setPages(0)
    }
  }, [root, enabled, pageWidthMm, pageHeightMm, marginMm])

  useEffect(() => {
    if (pages < 2) return
    const update = () => {
      const doc = docRef.current
      if (!doc) return
      const pageH = Number.parseFloat(doc.style.getPropertyValue('--d-page-h'))
      if (!pageH) return
      const rect = doc.getBoundingClientRect()
      const k = rect.width > 0 ? doc.offsetWidth / rect.width : 1
      const probe = (window.innerHeight / 2 - rect.top) * k
      const page = Math.floor(probe / (pageH + PAGE_GAP_PX)) + 1
      setCurrent(Math.min(pages, Math.max(1, page)))
    }
    update()
    // Capture: the scroller is the page or a dialog body.
    document.addEventListener('scroll', update, {
      capture: true,
      passive: true,
    })
    window.addEventListener('resize', update)
    return () => {
      document.removeEventListener('scroll', update, { capture: true })
      window.removeEventListener('resize', update)
    }
  }, [pages])

  if (pages < 2) return null
  return (
    <div
      role='status'
      aria-live='polite'
      data-testid='document-page-indicator'
      className='pointer-events-none fixed right-4 bottom-4 z-30 rounded-full border bg-background/95 px-3 py-1 font-medium text-foreground text-xs shadow-md backdrop-blur'
    >
      Página {current} de {pages}
    </div>
  )
}
