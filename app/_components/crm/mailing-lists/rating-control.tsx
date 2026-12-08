'use client'

import { cn } from '@/lib/utils'
import { ratingTone } from './mailing-list-labels'

/** Read-only pill: the list's 0-10 score, or a dash when it has none. */
export function RatingBadge({
  rating,
  className,
}: {
  rating: number | null
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex h-6 min-w-10 items-center justify-center gap-0.5 rounded-full border px-2 font-medium text-xs tabular-nums',
        ratingTone(rating),
        className,
      )}
      title={rating === null ? 'Sem nota' : `Nota ${rating} de 10`}
    >
      {rating === null ? '—' : rating}
      {rating === null ? null : (
        <span className='font-normal text-[10px] opacity-60'>/10</span>
      )}
    </span>
  )
}

const SCORES = Array.from({ length: 11 }, (_, i) => i)

/** 0-10 picker: click a score to set it, click it again to clear. */
export function RatingPicker({
  value,
  onChange,
  disabled,
}: {
  value: number | null
  onChange: (next: number | null) => void
  disabled?: boolean
}) {
  return (
    <fieldset className='m-0 flex min-w-0 flex-wrap gap-1 border-0 p-0'>
      <legend className='sr-only'>Nota da lista de 0 a 10</legend>
      {SCORES.map((score) => {
        const selected = value === score
        return (
          <button
            key={score}
            type='button'
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => onChange(selected ? null : score)}
            className={cn(
              'flex size-8 items-center justify-center rounded-md border font-medium text-xs tabular-nums transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
              selected
                ? cn(
                    'border-transparent',
                    ratingTone(score),
                    'ring-1 ring-current',
                  )
                : 'border-border text-muted-foreground hover:bg-muted',
            )}
          >
            {score}
          </button>
        )
      })}
    </fieldset>
  )
}
