import { createEvent, fireEvent, render, screen } from '@testing-library/react'
import { useRef } from 'react'
import { describe, expect, it } from 'vitest'
import { useHorizontalWheelScroll } from '@/app/_components/crm/table/use-horizontal-wheel-scroll'

function Scroller() {
  const ref = useRef<HTMLDivElement>(null)
  useHorizontalWheelScroll(ref)
  return <div ref={ref} data-testid='scroller' />
}

function setup({ scrollWidth = 1000, clientWidth = 400, scrollLeft = 0 } = {}) {
  render(<Scroller />)
  const el = screen.getByTestId('scroller')
  Object.defineProperty(el, 'scrollWidth', { value: scrollWidth })
  Object.defineProperty(el, 'clientWidth', { value: clientWidth })
  Object.defineProperty(el, 'scrollLeft', {
    value: scrollLeft,
    writable: true,
    configurable: true,
  })
  return el
}

function wheel(
  el: HTMLElement,
  init: {
    deltaY?: number
    deltaX?: number
    ctrlKey?: boolean
    shiftKey?: boolean
  },
) {
  const event = createEvent.wheel(el, { cancelable: true, ...init })
  fireEvent(el, event)
  return event
}

describe('useHorizontalWheelScroll', () => {
  it('turns a vertical wheel into horizontal scroll and prevents the default', () => {
    const el = setup()
    const event = wheel(el, { deltaY: 120 })
    expect(el.scrollLeft).toBe(120)
    expect(event.defaultPrevented).toBe(true)
    wheel(el, { deltaY: -50 })
    expect(el.scrollLeft).toBe(70)
  })

  it('clamps to the scrollable range', () => {
    const el = setup({ scrollLeft: 580 })
    wheel(el, { deltaY: 100 })
    expect(el.scrollLeft).toBe(600)
  })

  it('lets the event through at the end edge', () => {
    const el = setup({ scrollLeft: 600 })
    const event = wheel(el, { deltaY: 100 })
    expect(event.defaultPrevented).toBe(false)
    expect(el.scrollLeft).toBe(600)
  })

  it('lets the event through at the start edge when scrolling back', () => {
    const el = setup({ scrollLeft: 0 })
    const event = wheel(el, { deltaY: -100 })
    expect(event.defaultPrevented).toBe(false)
  })

  it('does nothing without horizontal overflow', () => {
    const el = setup({ scrollWidth: 400, clientWidth: 400 })
    const event = wheel(el, { deltaY: 100 })
    expect(event.defaultPrevented).toBe(false)
    expect(el.scrollLeft).toBe(0)
  })

  it('keeps trackpad, zoom and Shift gestures native', () => {
    const el = setup()
    expect(wheel(el, { deltaX: 80, deltaY: 10 }).defaultPrevented).toBe(false)
    expect(wheel(el, { deltaY: 100, ctrlKey: true }).defaultPrevented).toBe(
      false,
    )
    expect(wheel(el, { deltaY: 100, shiftKey: true }).defaultPrevented).toBe(
      false,
    )
    expect(el.scrollLeft).toBe(0)
  })
})
