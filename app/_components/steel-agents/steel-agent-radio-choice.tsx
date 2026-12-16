import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/lib/utils'

/**
 * One option of a visual radio group (swatch, avatar, chip): a native radio
 * kept visually hidden inside a label that carries the styling, so the
 * keyboard and the accessible name come from the browser.
 */
export function SteelAgentRadioChoice({
  name,
  label,
  checked,
  disabled,
  onSelect,
  className,
  style,
  children,
}: {
  name: string
  label: string
  checked: boolean
  disabled?: boolean
  onSelect: () => void
  className?: string
  style?: CSSProperties
  children?: ReactNode
}) {
  return (
    <label
      title={label}
      style={style}
      className={cn(
        'block cursor-pointer has-focus-visible:ring-2 has-focus-visible:ring-ring/50 has-disabled:cursor-not-allowed has-disabled:opacity-50',
        className,
      )}
    >
      <input
        type='radio'
        name={name}
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={onSelect}
        className='sr-only'
      />
      {children}
    </label>
  )
}
