'use client'

import * as React from 'react'
import { createPortal } from 'react-dom'
import { SINGLE_SERIES } from '@/app/_components/crm/dashboard/widget-data'
import { cn } from '@/lib/utils'
import type { ChartConfig } from '@/src/schemas/crm-dashboard.schema'

export type LegendItem = { label: string; color: string }

const EMPTY_LEGEND_LABEL = 'Sem valor'
const POINTER_GAP = 14
const VIEWPORT_PADDING = 8

/** Itens da legenda: uma cor por série (ordem da paleta), nome nunca vazio. */
export function legendItemsOf(
  keys: string[],
  palette: string[],
  config: Pick<ChartConfig, 'legend' | 'yAxisName'>,
): LegendItem[] {
  const items = keys.map((key, index) => ({
    label: key.trim() === '' || key.trim() === '—' ? EMPTY_LEGEND_LABEL : key,
    color: palette[index % palette.length],
  }))
  const lone = items.length === 1 ? items[0].label : null
  const redundant =
    lone !== null && (lone === SINGLE_SERIES || lone === config.yAxisName)
  return config.legend && items.length > 0 && !redundant ? items : []
}

/**
 * Legenda HTML abaixo do gráfico: quebra em várias linhas, centralizada e
 * fora da área do SVG — não sobrepõe o eixo X por construção.
 */
export function ChartLegend({
  items,
  large,
}: {
  items: LegendItem[]
  large?: boolean
}) {
  if (items.length === 0) return null
  return (
    <ul
      data-testid='chart-legend'
      className={cn(
        'flex max-h-24 shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 overflow-y-auto px-2 pt-1 pb-1 text-xs',
        large && 'max-h-36 gap-x-4 text-base',
      )}
    >
      {items.map((item) => (
        <li
          key={item.label}
          title={item.label}
          className='flex min-w-0 max-w-40 items-center gap-1.5'
        >
          <span
            aria-hidden
            className='size-2.5 shrink-0 rounded-sm'
            style={{ background: item.color }}
          />
          <span className='truncate'>{item.label}</span>
        </li>
      ))}
    </ul>
  )
}

/** Gráfico em cima, legenda embaixo: a legenda ocupa o seu próprio espaço. */
export function ChartFrame({
  legend,
  children,
}: {
  legend: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className='flex h-full w-full flex-col text-muted-foreground'>
      <div className='min-h-0 flex-1'>{children}</div>
      {legend}
    </div>
  )
}

const pointer = { x: 0, y: 0 }
let pointerTracked = false

function trackPointer() {
  if (pointerTracked || typeof window === 'undefined') return
  pointerTracked = true
  window.addEventListener(
    'pointermove',
    (event) => {
      pointer.x = event.clientX
      pointer.y = event.clientY
    },
    { passive: true },
  )
}
trackPointer()

/**
 * Tooltip em portal no `body`, posição fixa seguindo o ponteiro: o card do
 * widget (overflow hidden) não o corta, e ele vira para o outro lado do
 * cursor perto das bordas da janela.
 */
export function ChartTooltip({
  color,
  title,
  label,
  value,
  large,
}: {
  color?: string
  title?: string
  label: string
  value: string | number
  large?: boolean
}) {
  const ref = React.useRef<HTMLDivElement>(null)

  React.useLayoutEffect(() => {
    const place = () => {
      const el = ref.current
      if (!el) return
      const { offsetWidth: width, offsetHeight: height } = el
      let left = pointer.x + POINTER_GAP
      let top = pointer.y + POINTER_GAP
      if (left + width > window.innerWidth - VIEWPORT_PADDING) {
        left = pointer.x - width - POINTER_GAP
      }
      if (top + height > window.innerHeight - VIEWPORT_PADDING) {
        top = pointer.y - height - POINTER_GAP
      }
      el.style.left = `${Math.max(VIEWPORT_PADDING, left)}px`
      el.style.top = `${Math.max(VIEWPORT_PADDING, top)}px`
    }
    place()
    const onMove = (event: PointerEvent) => {
      pointer.x = event.clientX
      pointer.y = event.clientY
      place()
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => window.removeEventListener('pointermove', onMove)
  }, [])

  if (typeof document === 'undefined') return null
  return createPortal(
    <div
      ref={ref}
      role='tooltip'
      data-testid='chart-tooltip'
      className={cn(
        'pointer-events-none fixed top-0 left-0 z-[100] max-w-72 rounded-md border bg-popover px-2.5 py-1.5 text-popover-foreground text-xs shadow-md',
        large && 'text-base',
      )}
    >
      {title ? <div className='mb-0.5 font-medium'>{title}</div> : null}
      <div className='flex items-center gap-1.5'>
        {color ? (
          <span
            aria-hidden
            className='size-2.5 shrink-0 rounded-sm'
            style={{ background: color }}
          />
        ) : null}
        <span className='truncate'>{label}</span>
        <span className='font-semibold tabular-nums'>{value}</span>
      </div>
    </div>,
    document.body,
  )
}
