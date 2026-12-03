'use client'

import { useRef, useState } from 'react'
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from '@/components/ui/combobox'

/**
 * Multi-select list filtered by typing. Any typed text can be added as a custom
 * value: pick "Adicionar …" (always the first option) or press Enter with no
 * option highlighted.
 */
export function ApolloMultiSelect({
  id,
  value,
  onChange,
  options,
  placeholder,
  max = 30,
}: {
  id: string
  value: string[]
  onChange: (next: string[]) => void
  options: readonly string[]
  placeholder?: string
  max?: number
}) {
  const anchor = useComboboxAnchor()
  const [draft, setDraft] = useState('')
  const highlighted = useRef<string | undefined>(undefined)
  const typed = draft.trim()
  const known = new Set([...value, ...options].map((v) => v.toLowerCase()))
  const isCustom = (item: string) =>
    item === typed && !known.has(typed.toLowerCase())
  const items = [
    ...new Set([
      ...(typed && !known.has(typed.toLowerCase()) ? [typed] : []),
      ...value,
      ...options,
    ]),
  ]

  function addTyped() {
    if (!typed) return
    if (!known.has(typed.toLowerCase())) {
      onChange([...value, typed].slice(0, max))
    }
    setDraft('')
  }

  return (
    <Combobox
      multiple
      items={items}
      value={value}
      inputValue={draft}
      onInputValueChange={setDraft}
      onItemHighlighted={(item) => {
        highlighted.current = item as string | undefined
      }}
      onValueChange={(next) => {
        setDraft('')
        onChange((next as string[]).slice(0, max))
      }}
    >
      <ComboboxChips ref={anchor}>
        <ComboboxValue>
          {(selected: string[]) => (
            <>
              {selected.map((item) => (
                <ComboboxChip key={item}>{item}</ComboboxChip>
              ))}
              <ComboboxChipsInput
                id={id}
                placeholder={placeholder}
                onKeyDown={(event) => {
                  if (
                    event.key === 'Enter' &&
                    typed &&
                    highlighted.current === undefined
                  ) {
                    event.preventDefault()
                    addTyped()
                  }
                }}
              />
            </>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>Nada encontrado</ComboboxEmpty>
        <ComboboxList>
          {(item: string) => (
            <ComboboxItem key={item} value={item}>
              {isCustom(item) ? `Adicionar “${item}”` : item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
