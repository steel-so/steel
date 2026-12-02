'use client'

import { useState } from 'react'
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

/** Multi-select list filtered by typing; a typed value outside the list is offered too. */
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
  const typed = draft.trim()
  const items = [...new Set([...value, ...options, ...(typed ? [typed] : [])])]

  return (
    <Combobox
      multiple
      items={items}
      value={value}
      inputValue={draft}
      onInputValueChange={setDraft}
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
              <ComboboxChipsInput id={id} placeholder={placeholder} />
            </>
          )}
        </ComboboxValue>
      </ComboboxChips>
      <ComboboxContent anchor={anchor}>
        <ComboboxEmpty>Nada encontrado</ComboboxEmpty>
        <ComboboxList>
          {(item: string) => (
            <ComboboxItem key={item} value={item}>
              {item}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  )
}
