'use client'

import { Cancel01Icon } from '@hugeicons-pro/core-stroke-rounded'
import { useState } from 'react'
import { SteelIcon } from '@/components/icon/icon'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'

/**
 * Free-text multi-value field: Enter or comma adds a chip, × removes it.
 * With `normalize`, each value is cleaned first and a null result is refused
 * (nothing is added, `invalidMessage` shows under the field).
 */
export function ApolloTagInput({
  id,
  value,
  onChange,
  placeholder,
  max = 30,
  normalize,
  invalidMessage,
}: {
  id: string
  value: string[]
  onChange: (next: string[]) => void
  placeholder?: string
  max?: number
  normalize?: (raw: string) => string | null
  invalidMessage?: string
}) {
  const [draft, setDraft] = useState('')
  const [invalid, setInvalid] = useState(false)

  function commit(raw: string) {
    const parts = raw
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
    if (parts.length === 0) return
    const next = [...value]
    const refused: string[] = []
    for (const raw of parts) {
      const part = normalize ? normalize(raw) : raw
      if (part === null) {
        refused.push(raw)
        continue
      }
      if (next.length >= max) break
      if (!next.some((item) => item.toLowerCase() === part.toLowerCase())) {
        next.push(part)
      }
    }
    if (next.length !== value.length) onChange(next)
    setInvalid(refused.length > 0)
    setDraft(refused.join(', '))
  }

  return (
    <div className='flex min-w-0 flex-col gap-2'>
      <Input
        id={id}
        value={draft}
        placeholder={placeholder}
        onChange={(event) => {
          const text = event.target.value
          setInvalid(false)
          if (text.includes(',')) commit(text)
          else setDraft(text)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit(draft)
          } else if (event.key === 'Backspace' && !draft && value.length > 0) {
            onChange(value.slice(0, -1))
          }
        }}
        onBlur={() => commit(draft)}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
      />
      {invalid && invalidMessage ? (
        <p id={`${id}-error`} role='alert' className='text-destructive text-xs'>
          {invalidMessage}
        </p>
      ) : null}
      {value.length > 0 ? (
        <ul className='flex min-w-0 flex-wrap gap-1.5'>
          {value.map((item) => (
            <li key={item} className='min-w-0'>
              <Badge variant='secondary' className='max-w-full gap-1'>
                <span className='truncate'>{item}</span>
                <button
                  type='button'
                  aria-label={`Remover ${item}`}
                  className='rounded-sm opacity-70 hover:opacity-100'
                  onClick={() => onChange(value.filter((v) => v !== item))}
                >
                  <SteelIcon icon={Cancel01Icon} strokeWidth={2} />
                </button>
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
