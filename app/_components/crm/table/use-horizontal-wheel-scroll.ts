import { type RefObject, useEffect } from 'react'

/**
 * Lets the mouse wheel scroll a wide table sideways. A vertical wheel turn
 * moves `scrollLeft` while the container can still go that way; at either
 * edge, with no horizontal overflow, on trackpad (horizontal-dominant)
 * gestures, Shift+wheel and pinch-zoom (Ctrl) the native behaviour stays.
 */
export function wheelToHorizontalScroll(
  element: HTMLElement,
  event: WheelEvent,
): void {
  if (event.defaultPrevented || event.ctrlKey || event.shiftKey) return
  if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return
  const maxScroll = element.scrollWidth - element.clientWidth
  if (maxScroll <= 0) return
  const canScroll =
    event.deltaY > 0 ? element.scrollLeft < maxScroll : element.scrollLeft > 0
  if (!canScroll) return
  element.scrollLeft = Math.min(
    Math.max(element.scrollLeft + event.deltaY, 0),
    maxScroll,
  )
  event.preventDefault()
}

/**
 * Attaches `wheelToHorizontalScroll` to `ref` with a non-passive listener.
 * Re-checked every render so a container mounted later (view switch) is found.
 */
export function useHorizontalWheelScroll(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const onWheel = (event: WheelEvent) =>
      wheelToHorizontalScroll(element, event)
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  })
}
